// Estação de impressão da Japa Pastel (ESP32-S3 + impressora BLE MPT-II).
//
// A estação é burra de propósito: pergunta ao servidor se há cupom, recebe os bytes prontos,
// imprime, espera a impressora confirmar e conta o que aconteceu. Ela nunca reimprime sozinha
// um cupom que começou a enviar: as anotações na memória sobrevivem a falta de luz.

#include <esp_heap_caps.h>
#include <esp_task_wdt.h>

#include "config.h"
#include "led.h"
#include "net.h"
#include "ota.h"
#include "portal.h"
#include "printer.h"
#include "storage.h"

namespace {

constexpr size_t MAX_RESULTS = 4;
PendingResult results[MAX_RESULTS];
size_t resultCount = 0;

bool serverOk = false;
uint32_t serverFailingSince = 0;  // millis() da primeira falha seguida (ou do início)
uint32_t nextPollAt = 0;  // millis()
uint8_t failures = 0;
uint8_t unauthorized = 0;
uint8_t badRequests = 0;

constexpr size_t SERVER_RETRY_COUNT = sizeof(SERVER_RETRY_MS) / sizeof(SERVER_RETRY_MS[0]);

void queueResult(int32_t jobId, const char* outcome, const char* detail) {
  if (resultCount == MAX_RESULTS) return;  // não acontece: só pede trabalho sem resultado pendente
  PendingResult& r = results[resultCount++];
  r.jobId = jobId;
  strlcpy(r.outcome, outcome, sizeof r.outcome);
  strlcpy(r.detail, detail ? detail : "", sizeof r.detail);
}

bool knownOutcome(const String& outcome) {
  return outcome == "printed" || outcome == "not_sent" || outcome == "uncertain" ||
         outcome == "paper_out_after" || outcome == "error";
}

// Anotação da vez anterior. "Comecei" sem resultado: a luz caiu no meio, ninguém sabe se o
// papel saiu, então vira "uncertain" (conferir) e nunca reimpressão.
void recoverJournal() {
  Journal j = journalLoad();
  if (j.phase == JOURNAL_STARTED) {
    journalFinish(j.jobId, "uncertain", "");
    queueResult(j.jobId, "uncertain", "");
    LOGF("[main] trabalho %ld ficou pela metade: avisando \"uncertain\"\n", (long)j.jobId);
  } else if (j.phase == JOURNAL_FINISHED) {
    const char* outcome = knownOutcome(j.outcome) ? j.outcome.c_str() : "uncertain";
    queueResult(j.jobId, outcome, j.detail.c_str());
    LOGF("[main] resultado guardado do trabalho %ld: %s\n", (long)j.jobId, outcome);
  }
}

void watchdogBegin() {
  esp_task_wdt_config_t cfg = {
      .timeout_ms = WDT_TIMEOUT_MS,
      .idle_core_mask = 1 << 0,
      .trigger_panic = true,  // travou: reinicia
  };
  esp_task_wdt_reconfigure(&cfg);
  enableLoopWDT();  // o laço principal alimenta a cada volta; as esperas longas alimentam por dentro
}

// Reiniciar com o BOOT apertado faz a placa entrar no modo de gravação: espera soltar.
[[noreturn]] void restartIntoPortal(const char* note) {
  if (note) storageSetNote(note);
  storageRequestPortal();
  ledSet(Led::Portal);
  while (ledBootPressed()) {
    esp_task_wdt_reset();
    delay(50);
  }
  delay(300);
  ESP.restart();
  for (;;) delay(1000);
}

void handleJob(const PollOutput& out) {
  if (out.jobId < 1) return;
  if (!out.job) {
    // Bytes ilegíveis: nada foi para a impressora. Conta como erro para o servidor tentar de novo.
    journalFinish(out.jobId, "error", "cupom chegou com defeito");
    queueResult(out.jobId, "error", "cupom chegou com defeito");
    return;
  }
  LOGF("[main] trabalho %ld: %u bytes\n", (long)out.jobId, (unsigned)out.jobLen);
  PrintResult r = printJob(out.jobId, out.job, out.jobLen);
  queueResult(out.jobId, printOutcome(r), printDetail(r));
}

void pollOnce() {
  PollInput in{results, resultCount, printerConnected(), printerStateName(), printerErrorText(),
               printerReady() && resultCount == 0};
  PollOutput out;
  PollStatus status = netPoll(in, out);
  uint32_t now = millis();
  wifiServerResult(netLastStatus() > 0);  // sem resposta nenhuma por 2 min: troca de rede

  if (status == PollStatus::Ok) {
    serverOk = true;
    failures = unauthorized = badRequests = 0;
    otaServerOk();
    if (in.resultCount) {
      resultCount = 0;  // o servidor gravou: pode esquecer
      journalClear();
    }
    if (out.hasConfig) printerConfigure(out.config);
    if (out.hasJob && in.wantJob) {
      handleJob(out);
      nextPollAt = now;  // avisa o resultado e pega o próximo na hora
    } else if (in.resultCount && printerReady()) {
      nextPollAt = now;  // resultado entregue: já pede o próximo cupom
    } else {
      nextPollAt = now + out.pollMs;
      if (out.hasFirmware && resultCount == 0) otaRun(out.firmware);
    }
    free(out.job);
    return;
  }
  free(out.job);
  if (serverOk) serverFailingSince = now;  // conta a partir da primeira falha, não da última consulta boa
  serverOk = false;

  if (status == PollStatus::Unauthorized && ++unauthorized >= 3) {
    // O painel desconectou a estação (ou pareou outra). As anotações continuam guardadas e
    // vão com o token novo.
    LOGF("[main] token recusado 3 vezes: abrindo a configuração\n");
    storageClearToken();
    restartIntoPortal("A estação foi desconectada no painel. Gere um código novo na tela Impressora.");
  }
  if (status == PollStatus::BadRequest && resultCount && ++badRequests >= 3) {
    // Nunca deveria acontecer. Sem isto, um resultado estragado travaria a estação para sempre;
    // o servidor transforma o trabalho em "conferir" quando o prazo vence.
    LOGF("[main] servidor recusou os resultados 3 vezes: descartando\n");
    resultCount = 0;
    journalClear();
  }
  nextPollAt = now + SERVER_RETRY_MS[min((size_t)failures, SERVER_RETRY_COUNT - 1)];
  if (failures < 255) failures++;
}

// Com Wi-Fi mas falhando com o servidor há 15 min, reinicia: resolve TLS, DNS ou memória presos sem ninguém
// mexer. As anotações ficam guardadas. Também registra a memória livre a cada 10 min.
void selfCheck(bool online) {
  static uint32_t lastReport = 0;
  uint32_t now = millis();
  if (now - lastReport >= 600000UL) {
    lastReport = now;
    LOGF("[main] memória livre: interna %u (maior bloco %u), PSRAM %u\n",
         (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL),
         (unsigned)heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT),
         (unsigned)heap_caps_get_free_size(MALLOC_CAP_SPIRAM));
  }
  // Conta só falhas: fora do horário a estação fica 30 min sem consultar, e isso não é problema.
  if (online && !serverOk && now - serverFailingSince >= SERVER_REBOOT_AFTER_MS) {
    LOGF("[main] 15 min sem servidor com Wi-Fi: reiniciando\n");
    delay(100);
    ESP.restart();
  }
}

void showLight(bool online) {
  if (otaBusy()) ledSet(Led::Updating);
  else if (!online || !serverOk) ledSet(Led::NoNet);
  else if (!printerReady()) ledSet(Led::NoPrinter);
  else ledSet(Led::Ok);
}

}  // namespace

void setup() {
  Serial.begin(115200);
#if ARDUINO_USB_CDC_ON_BOOT && ARDUINO_USB_MODE
  Serial.setTxTimeoutMs(0);  // sem computador no USB, escrever no Serial não pode travar
#endif
  watchdogBegin();
  ledBegin();
  ledSet(Led::NoNet);
  storageBegin();
  otaBootCheck();
  LOGF("\n[main] estação %s\n", FW_VERSION);

  Settings s = storageLoad();
  if (s.server.isEmpty() && strlen(DEFAULT_SERVER_URL)) s.server = DEFAULT_SERVER_URL;
  bool asked = storageTakePortalRequest();
  if (asked || s.ssid1.isEmpty() || s.token.isEmpty() || s.server.isEmpty()) portalRun(s, storageTakeNote());

  recoverJournal();
  netBegin(s.server, s.token);
  wifiBegin(s);
  printerBegin(s.printerAddr);
  serverFailingSince = millis();
}

void loop() {
  static bool wasOnline = false;
  if (ledBootHeld()) restartIntoPortal(nullptr);

  bool online = wifiTick();
  if (online && !wasOnline) nextPollAt = millis();  // Wi-Fi voltou (ou trocou de rede): consulta já
  wasOnline = online;
  if (online && (int32_t)(millis() - nextPollAt) >= 0) pollOnce();
  // Com resultado para avisar, avisa primeiro: procurar a impressora pode levar ~20 s.
  if (!(online && resultCount)) printerTick();
  otaTick();
  selfCheck(online);
  showLight(online);
  delay(20);
}
