#include "ota.h"

#include <HTTPUpdate.h>
#include <Update.h>
#include <esp_ota_ops.h>
#include <esp_task_wdt.h>
#include <time.h>

#include "config.h"
#include "led.h"
#include "storage.h"

// Sem isto o core do Arduino marca a versão nova como boa logo na partida (initArduino).
// Devolvendo true, quem decide somos nós: depois da primeira consulta boa ao servidor.
extern "C" bool verifyRollbackLater() {
  return true;
}

// Uma versão ruim não pode ser baixada de novo em laço, nem depois de reiniciar. Fica na memória:
// - antes de baixar, a oferta ("versão|sha256") é marcada com a hora: se o download falhar ou a
//   placa travar no meio, a mesma oferta só é tentada de novo depois de 1 h;
// - instalada, vira "em teste" (fwTry). Se a placa voltar a rodar outra versão (a nova travou,
//   não falou com o servidor em 5 min, ou se apresenta com outro número), a oferta fica
//   proibida para sempre. Uma versão nova, com outro número ou outro arquivo, passa.

namespace {

bool pendingVerify = false;
bool busy = false;
uint32_t bootAt = 0;
size_t expectedSize = 0;

bool isSha256Hex(const String& s) {
  if (s.length() != 64) return false;
  for (size_t i = 0; i < s.length(); i++) {
    if (!isxdigit((unsigned char)s[i])) return false;
  }
  return true;
}

String offerId(const FirmwareOffer& offer) {
  String sha = offer.sha256;
  sha.toLowerCase();
  return offer.version + "|" + sha;
}

String versionOf(const String& id) {
  int bar = id.indexOf('|');
  return bar < 0 ? id : id.substring(0, bar);
}

// Segundos desde 1970 (0 se o relógio ainda não acertou: aí a espera de 1 h continua valendo).
uint32_t epochNow() {
  time_t t = time(nullptr);
  return t > 0 ? (uint32_t)t : 0;
}

bool blocked(const String& id) {
  uint32_t at = 0;
  if (storageFwBad(at) != id) return false;
  return at == 0 || epochNow() < at + OTA_RETRY_S;
}

// Chamado a cada 4 KB gravados (e uma vez antes, com 0). Alimenta o watchdog durante o
// download e recusa um arquivo de tamanho diferente do anunciado antes de gravar qualquer coisa.
void onProgress(int done, int total) {
  esp_task_wdt_reset();
  if ((size_t)total != expectedSize && Update.isRunning()) {
    LOGF("[ota] arquivo com %d bytes, anunciado %u\n", total, (unsigned)expectedSize);
    Update.abort();
  }
  (void)done;
}

}  // namespace

void otaBootCheck() {
  bootAt = millis();
  const esp_partition_t* running = esp_ota_get_running_partition();
  esp_ota_img_states_t state;
  if (running && esp_ota_get_state_partition(running, &state) == ESP_OK && state == ESP_OTA_IMG_PENDING_VERIFY) {
    pendingVerify = true;
    LOGF("[ota] versão %s em teste: fica se o servidor responder em 5 min\n", FW_VERSION);
  }
  String tried = storageFwTry();
  if (tried.length() && versionOf(tried) != FW_VERSION) {
    storageSetFwBad(tried, 0);
    storageSetFwTry("");
    LOGF("[ota] a versão %s não ficou (voltou para %s): não baixa de novo\n", versionOf(tried).c_str(), FW_VERSION);
  }
}

void otaServerOk() {
  if (!pendingVerify) return;
  pendingVerify = false;
  esp_ota_mark_app_valid_cancel_rollback();
  storageSetFwTry("");
  uint32_t at = 0;
  if (versionOf(storageFwBad(at)) == FW_VERSION) storageSetFwBad("", 0);
  LOGF("[ota] versão %s confirmada\n", FW_VERSION);
}

void otaTick() {
  if (!pendingVerify || millis() - bootAt < OTA_VERIFY_MS) return;
  pendingVerify = false;  // se não houver versão anterior para voltar, a chamada abaixo retorna
  LOGF("[ota] versão nova sem servidor em 5 min: voltando para a anterior\n");
  esp_ota_mark_app_invalid_rollback_and_reboot();
}

bool otaBusy() {
  return busy;
}

void otaRun(const FirmwareOffer& offer) {
  if (offer.version.isEmpty() || offer.version == FW_VERSION) return;
  String id = offerId(offer);
  if (blocked(id)) return;
  if (!isSha256Hex(offer.sha256) || offer.size == 0 || offer.size > ESP.getFreeSketchSpace() ||
      !(offer.url.startsWith("https://") || offer.url.startsWith("http://"))) {
    storageSetFwBad(id, 0);
    LOGF("[ota] anúncio inválido da versão %s: ignorado\n", offer.version.c_str());
    return;
  }
  // Marca antes de começar: se travar no meio do download, a placa não tenta de novo logo.
  uint32_t now = epochNow();
  storageSetFwBad(id, now ? now : 1);

  LOGF("[ota] baixando %s (%u bytes)\n", offer.version.c_str(), (unsigned)offer.size);
  busy = true;
  ledSet(Led::Updating);
  netDrop();  // a atualização abre a própria conexão (pode ser outro endereço)
  expectedSize = offer.size;
  String sha = offer.sha256;
  sha.toLowerCase();
  httpUpdate.rebootOnUpdate(false);
  httpUpdate.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  // O Update confere o SHA-256 em Update.end(), antes de marcar a outra metade para a partida.
  httpUpdate.setSHA256sum(sha);
  httpUpdate.onProgress(onProgress);
  esp_task_wdt_reset();
  HTTPUpdateResult result = httpUpdate.update(netClientFor(offer.url), offer.url, FW_VERSION);
  busy = false;
  if (result == HTTP_UPDATE_OK) {
    storageSetFwTry(id);
    LOGF("[ota] %s instalada, reiniciando\n", offer.version.c_str());
    delay(200);
    ESP.restart();
  }
  LOGF("[ota] versão %s não instalada: %s (de novo daqui a 1 h)\n", offer.version.c_str(),
       httpUpdate.getLastErrorString().c_str());
  netDrop();
}
