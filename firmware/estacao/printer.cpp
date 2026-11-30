#include "printer.h"

#include <esp_task_wdt.h>

#include "config.h"
#include "printer_link.h"
#include "storage.h"

namespace {

PrinterConfig cfg = {PRINTER_NAME, DEFAULT_CHUNK_SIZE, DEFAULT_CHUNK_DELAY_MS, DEFAULT_CONFIRM_TIMEOUT_MS};
String savedAddr;
bool connected = false;  // a última conexão deu certo e ainda não vimos ela cair

enum class Paper : uint8_t { Unknown, Ok, Out };
Paper paper = Paper::Unknown;
uint8_t missedStatus = 0;
uint32_t lastStatusAt = 0;
uint32_t lastAttemptAt = 0;
uint32_t retryWaitMs = 0;
uint8_t retryIndex = 0;
char lastError[48] = "";

constexpr size_t BLE_RETRY_COUNT = sizeof(BLE_RETRY_MS) / sizeof(BLE_RETRY_MS[0]);

void setError(const char* text) {
  strlcpy(lastError, text, sizeof lastError);
}

bool alive() {
  return connected && linkAlive();
}

// Espera 1, 2, 5, 10 e depois 30 s entre as tentativas.
void scheduleRetry() {
  retryWaitMs = BLE_RETRY_MS[retryIndex];
  if (retryIndex + 1 < BLE_RETRY_COUNT) retryIndex++;
  lastAttemptAt = millis();
}

void dropLink(const char* why) {
  linkDrop();
  connected = false;
  paper = Paper::Unknown;
  missedStatus = 0;
  setError(why);
  retryIndex = 0;
  scheduleRetry();
  LOGF("[ble] sem impressora: %s\n", why);
}

// DLE EOT 4: a impressora responde na hora, com papel ou sem.
bool statusPaper(uint8_t& raw) {
  static const uint8_t cmd[] = {0x10, 0x04, 0x04};
  uint32_t pos = linkRxMark();
  if (linkWrite(cmd, sizeof cmd) != WriteResult::Ok) return false;
  uint32_t start = millis();
  while (millis() - start < STATUS_WAIT_MS) {
    uint8_t b;
    while (linkRxNext(pos, b)) {
      if (isStatusByte(b)) {
        raw = b;
        return true;
      }
    }
    if (!linkAlive()) return false;
    delay(10);
  }
  return false;
}

void refreshStatus() {
  lastStatusAt = millis();
  uint8_t raw;
  if (statusPaper(raw)) {
    missedStatus = 0;
    paper = isPaperEnd(raw) ? Paper::Out : Paper::Ok;
    setError("");
    return;
  }
  if (++missedStatus >= 2) dropLink("impressora não responde");
}

bool connectPrinter() {
  const char* why = "";
  if (!linkConnect(cfg.name, savedAddr, why)) {
    setError(why);
    return false;
  }
  connected = true;
  paper = Paper::Unknown;
  missedStatus = 0;
  storageSavePrinterAddr(savedAddr);
  setError("");
  refreshStatus();
  return true;
}

PrintResult finish(int32_t jobId, PrintResult r) {
  journalFinish(jobId, printOutcome(r), printDetail(r));
  LOGF("[ble] trabalho %ld: %s %s (bytes vindos de outros canais até agora: %lu)\n", (long)jobId,
       printOutcome(r), printDetail(r), (unsigned long)linkRxOther());
  return r;
}

// Espera a resposta ao GS r 1 depois de pos. Bytes enviados não contam como impresso: só essa
// resposta, que vem quando o papel terminou de sair. Bytes com cara de resposta do DLE EOT
// (isStatusByte) são ignorados: uma resposta atrasada da checagem não passa por confirmação.
// A MPT-II respondeu 0x60 ao GS r 1 no teste, que não tem essa cara.
bool waitReply(uint32_t pos, uint32_t timeoutMs) {
  uint32_t start = millis();
  while (millis() - start < timeoutMs && linkAlive()) {
    uint8_t b;
    while (linkRxNext(pos, b)) {
      if (!isStatusByte(b)) return true;
    }
    esp_task_wdt_reset();
    delay(20);
  }
  return false;
}

}  // namespace

bool isStatusByte(uint8_t b) {
  return (b & 0x93) == 0x12;  // bits fixos da resposta Epson: 1 e 4 ligados, 0 e 7 desligados
}

bool isPaperEnd(uint8_t status) {
  return (status & 0x60) == 0x60;
}

void printerBegin(const String& addr) {
  savedAddr = addr;
  linkBegin();
}

void printerConfigure(const PrinterConfig& next) {
  if (next.name[0]) strlcpy(cfg.name, next.name, sizeof cfg.name);
  cfg.chunkSize = constrain(next.chunkSize, 1, 512);
  cfg.chunkDelayMs = constrain(next.chunkDelayMs, 0, 2000);
  cfg.confirmTimeoutMs = constrain(next.confirmTimeoutMs, 1000UL, 120000UL);
}

void printerTick() {
  if (connected) {
    if (!linkAlive()) {
      dropLink("a conexão caiu");
      return;
    }
    // Sem papel ou sem leitura ainda: confere mais vezes para voltar logo.
    uint32_t every = paper == Paper::Ok ? KEEPALIVE_STATUS_MS : PAPER_RECHECK_MS;
    if (millis() - lastStatusAt >= every) refreshStatus();
    return;
  }
  if (millis() - lastAttemptAt < retryWaitMs) return;
  if (connectPrinter()) {
    retryIndex = 0;
    return;
  }
  scheduleRetry();
}

bool printerConnected() {
  return alive();
}

bool printerReady() {
  return alive() && paper == Paper::Ok;
}

const char* printerStateName() {
  if (!alive()) return "off";
  if (paper == Paper::Ok) return "ok";
  if (paper == Paper::Out) return "paper_out";
  return nullptr;
}

const char* printerErrorText() {
  return lastError;
}

PrintResult printJob(int32_t jobId, const uint8_t* data, size_t len) {
  // 1. Confere a impressora antes de mandar qualquer byte do cupom.
  if (!alive()) return finish(jobId, PrintResult::NotSentOff);
  uint8_t raw;
  if (!statusPaper(raw)) {
    dropLink("impressora não responde");
    return finish(jobId, PrintResult::NotSentOff);
  }
  lastStatusAt = millis();
  missedStatus = 0;
  if (isPaperEnd(raw)) {
    paper = Paper::Out;
    return finish(jobId, PrintResult::NotSentPaper);
  }
  paper = Paper::Ok;
  // Deixa passar uma cópia atrasada da resposta acima antes de enviar: num cupom de um pedaço
  // só, ela chegaria depois do envio e pareceria a confirmação.
  delay(150);

  // 2. Anota "comecei" antes do primeiro byte. Sem anotação, não envia.
  if (!journalStart(jobId)) {
    setError("a memória da estação falhou");
    return finish(jobId, PrintResult::StorageError);
  }
  // 3. Envia em pedaços. Falha num pedaço depois do primeiro: parte do cupom pode ter saído.
  // No primeiro, só é "error" (o servidor tenta de novo) se é certo que nada chegou.
  size_t chunk = min((size_t)cfg.chunkSize, linkMaxWrite());
  for (size_t off = 0; off < len; off += chunk) {
    esp_task_wdt_reset();
    size_t n = min(chunk, len - off);
    WriteResult w = linkWrite(data + off, n);
    if (w != WriteResult::Ok) {
      setError("o envio para a impressora falhou");
      bool nothingSent = off == 0 && w == WriteResult::NotSent;
      return finish(jobId, nothingSent ? PrintResult::Error : PrintResult::Uncertain);
    }
    if (off + n < len) delay(cfg.chunkDelayMs);
  }

  // 4. Espera a resposta do GS r 1 do fim do cupom (1 a 3 s num cupom normal). Marca depois do
  // último pedaço: nada que chegou durante o envio conta.
  if (!waitReply(linkRxMark(), cfg.confirmTimeoutMs)) {
    setError("a impressora não confirmou o cupom");
    return finish(jobId, PrintResult::Uncertain);
  }

  // 5. Papel depois do cupom. Sem resposta aqui também não dá para afirmar que saiu.
  delay(300);
  if (!statusPaper(raw)) return finish(jobId, PrintResult::Uncertain);
  lastStatusAt = millis();
  if (isPaperEnd(raw)) {
    paper = Paper::Out;
    return finish(jobId, PrintResult::PaperOutAfter);
  }
  setError("");
  return finish(jobId, PrintResult::Printed);  // 6. anota o resultado (em finish)
}

const char* printOutcome(PrintResult r) {
  switch (r) {
    case PrintResult::Printed: return "printed";
    case PrintResult::NotSentOff:
    case PrintResult::NotSentPaper: return "not_sent";
    case PrintResult::Uncertain: return "uncertain";
    case PrintResult::PaperOutAfter: return "paper_out_after";
    case PrintResult::Error:
    case PrintResult::StorageError: return "error";
  }
  return "uncertain";
}

const char* printDetail(PrintResult r) {
  switch (r) {
    case PrintResult::NotSentOff: return "printer_off";
    case PrintResult::NotSentPaper: return "paper_out";
    case PrintResult::Error: return "falha ao enviar para a impressora";
    case PrintResult::StorageError: return "a memória da estação falhou";
    default: return "";
  }
}
