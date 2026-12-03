#include "net.h"

#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <WiFi.h>
#include <esp_task_wdt.h>
#include <esp_timer.h>
#include <mbedtls/base64.h>
#include <time.h>

namespace {

// ---------- Wi-Fi ----------
// Rede 0 é a da loja, 1 é a reserva. A reserva entra em dois casos:
// - o Wi-Fi da loja não conecta (alterna a cada tentativa de 15 s);
// - o Wi-Fi conecta, mas a internet caiu (o roteador continua ligado): 2 min de consultas sem
//   chegar ao servidor trocam de rede. Da reserva, a cada 10 min testa a da loja por 1 min e
//   fica nela se o servidor responder.
String ssids[2];
String passes[2];
uint8_t current = 0;
bool wasConnected = false;
uint32_t lastOkAt = 0;
uint32_t attemptAt = 0;
uint32_t connectedAt = 0;   // quando a conexão atual subiu
bool failing = false;       // as consultas desta conexão não estão chegando ao servidor
uint32_t failingSince = 0;
bool probing = false;       // voltou para a rede da loja só para testar
uint8_t lastWorking = 0;    // rede onde o servidor respondeu por último (fica gravada)

bool hasBackup() {
  return ssids[1].length() > 0;
}

void startAttempt(uint8_t which) {
  current = which;
  if (which == 1) probing = false;
  WiFi.disconnect();
  WiFi.begin(ssids[which].c_str(), passes[which].c_str());
  attemptAt = millis();
  LOGF("[wifi] tentando \"%s\"\n", ssids[which].c_str());
}

void switchTo(uint8_t which, bool probe) {
  wasConnected = false;
  startAttempt(which);
  probing = probe;
}

// ---------- Relógio ----------
bool clockStarted = false;
bool clockWaited = false;

bool clockValid() {
  return time(nullptr) > 1700000000;  // depois de nov/2023: o NTP já respondeu
}

// ---------- Servidor ----------
NetworkClientSecure tls;
NetworkClient plain;
HTTPClient http;
bool tlsConfigured = false;
String baseUrl;
String bearer;
int lastStatus = 0;

// POST de JSON. A conexão fica aberta entre as consultas (sem refazer o TLS a cada 3 s). Se ela
// estava velha (o servidor fechou), tenta de novo uma vez com conexão nova. A primeira tentativa
// pode ter chegado ao servidor antes de a resposta se perder: a segunda manda `retryBody`, quando
// existe (a consulta sem pedir trabalho, para não pegar um segundo cupom). Resultados repetidos o
// servidor aceita sem efeito duplicado.
int postJson(const String& url, const String& body, const String& auth, String& response,
             const String* retryBody = nullptr) {
  NetworkClient& client = netClientFor(url);
  bool reused = client.connected();
  for (int attempt = 0;; attempt++) {
    esp_task_wdt_reset();
    if (!http.begin(client, url)) return HTTPC_ERROR_CONNECTION_REFUSED;
    http.setReuse(true);
    http.setConnectTimeout(HTTP_CONNECT_TIMEOUT_MS);
    http.setTimeout(HTTP_TIMEOUT_MS);
    http.addHeader("Content-Type", "application/json");
    if (auth.length()) http.addHeader("Authorization", auth);
    int code = http.POST(attempt > 0 && retryBody ? *retryBody : body);
    if (code > 0) response = http.getString();
    http.end();
    esp_task_wdt_reset();
    if (code > 0) return code;
    client.stop();
    LOGF("[net] falhou (%d): %s\n", code, HTTPClient::errorToString(code).c_str());
    if (!reused || attempt > 0) return code;
  }
}

void decodeJob(const char* b64, PollOutput& out) {
  size_t inLen = strlen(b64);
  size_t need = 0;
  mbedtls_base64_decode(nullptr, 0, &need, (const unsigned char*)b64, inLen);
  if (need == 0 || need > MAX_JOB_BYTES) return;
  uint8_t* buf = (uint8_t*)heap_caps_malloc(need, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (!buf) buf = (uint8_t*)malloc(need);
  if (!buf) return;
  size_t got = 0;
  if (mbedtls_base64_decode(buf, need, &got, (const unsigned char*)b64, inLen) != 0 || got == 0) {
    free(buf);
    return;
  }
  out.job = buf;
  out.jobLen = got;
}

bool parsePoll(const String& text, PollOutput& out) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, text);
  if (err) {
    LOGF("[net] resposta ilegível: %s\n", err.c_str());
    return false;
  }
  long pollMs = doc["pollMs"] | (long)DEFAULT_POLL_MS;
  out.pollMs = constrain(pollMs, 1000L, 3600000L);  // até 1 h: fora do horário da loja o servidor pede 30 min

  JsonObjectConst config = doc["config"].as<JsonObjectConst>();
  if (!config.isNull()) {
    out.hasConfig = true;
    strlcpy(out.config.name, config["printerName"] | PRINTER_NAME, sizeof out.config.name);
    out.config.chunkSize = constrain(config["chunkSize"] | DEFAULT_CHUNK_SIZE, 1, 512);
    out.config.chunkDelayMs = constrain(config["chunkDelayMs"] | DEFAULT_CHUNK_DELAY_MS, 0, 2000);
    out.config.confirmTimeoutMs = constrain(config["confirmTimeoutMs"] | DEFAULT_CONFIRM_TIMEOUT_MS, 1000L, 120000L);
  }

  JsonObjectConst job = doc["job"].as<JsonObjectConst>();
  if (!job.isNull()) {
    out.hasJob = true;
    out.jobId = job["id"] | 0;
    decodeJob(job["bytes"] | "", out);  // sem bytes válidos: out.job fica nulo
  }

  JsonObjectConst fw = doc["firmware"].as<JsonObjectConst>();
  if (!fw.isNull()) {
    out.hasFirmware = true;
    out.firmware.version = (const char*)(fw["version"] | "");
    out.firmware.url = (const char*)(fw["url"] | "");
    out.firmware.sha256 = (const char*)(fw["sha256"] | "");
    out.firmware.size = fw["size"] | 0UL;
  }
  return true;
}

}  // namespace

void wifiBegin(const Settings& s) {
  ssids[0] = s.ssid1;
  passes[0] = s.pass1;
  ssids[1] = s.ssid2;
  passes[1] = s.pass2;
  WiFi.persistent(false);  // a senha já fica na nossa memória; não gasta a flash a cada tentativa
  WiFi.setHostname("japa-impressora");
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(false);  // nós alternamos entre a rede da loja e a reserva
  lastOkAt = millis();
  // Começa pela rede onde o servidor respondeu por último (depois de reiniciar sem internet
  // na loja, não perde mais 2 min na rede que não funciona).
  lastWorking = storageWifiLast() == 1 && hasBackup() ? 1 : 0;
  startAttempt(lastWorking);
}

bool wifiTick() {
  uint32_t now = millis();
  if (WiFi.status() == WL_CONNECTED) {
    if (!wasConnected) {
      LOGF("[wifi] conectado a \"%s\", IP %s\n", ssids[current].c_str(), WiFi.localIP().toString().c_str());
      connectedAt = now;
      failing = false;
    }
    wasConnected = true;
    lastOkAt = now;
    if (!hasBackup()) return true;
    uint32_t limit = probing && current == 0 ? WIFI_PROBE_MS : WIFI_FAILOVER_MS;
    if (failing && now - failingSince >= limit) {
      LOGF("[wifi] \"%s\" conectada, mas sem chegar ao servidor: trocando de rede\n", ssids[current].c_str());
      switchTo(current ^ 1, false);
      return false;
    }
    if (current == 1 && !failing && now - connectedAt >= WIFI_PRIMARY_RETRY_MS) {
      LOGF("[wifi] na reserva há 10 min: testando a rede da loja\n");
      switchTo(0, true);
      return false;
    }
    return true;
  }
  if (wasConnected) {
    wasConnected = false;
    startAttempt(current);  // caiu: primeiro tenta a mesma rede
  } else if (now - attemptAt >= WIFI_TRY_MS) {
    startAttempt(ssids[1].length() ? current ^ 1 : 0);
  }
  if (now - lastOkAt >= WIFI_REBOOT_AFTER_MS) {
    LOGF("[wifi] 10 min sem rede: reiniciando\n");
    delay(100);
    ESP.restart();
  }
  return false;
}

void netSyncClock() {
  if (!clockStarted) {
    configTime(0, 0, "pool.ntp.org", "time.google.com");
    clockStarted = true;
  }
  if (clockWaited || clockValid()) return;
  uint32_t start = millis();
  while (!clockValid() && millis() - start < NTP_WAIT_MS) {
    esp_task_wdt_reset();
    delay(100);
  }
  clockWaited = true;  // não segura de novo: o NTP continua tentando sozinho
  LOGF("[net] relógio %s\n", clockValid() ? "certo" : "ainda sem hora");
}

void wifiServerResult(bool reached) {
  if (reached) {
    failing = false;
    probing = false;
    if (current != lastWorking) {
      lastWorking = current;
      storageSaveWifiLast(current);
    }
  } else if (!failing) {
    failing = true;
    failingSince = millis();
  }
}

String netTrimUrl(String url) {
  url.trim();
  while (url.endsWith("/")) url.remove(url.length() - 1);
  return url;
}

void netBegin(const String& server, const String& token) {
  baseUrl = netTrimUrl(server);
  bearer = "Bearer " + token;
}

NetworkClient& netClientFor(const String& url) {
  if (url.startsWith("https://")) {
    if (!tlsConfigured) {
      tls.useBuiltinCACertBundle();  // pacote de certificados que vem com o core
      tls.setHandshakeTimeout(TLS_HANDSHAKE_TIMEOUT_S);
      tlsConfigured = true;
    }
    return tls;
  }
  return plain;  // http:// só para teste na rede local
}

void netDrop() {
  http.end();
  tls.stop();
  plain.stop();
}

int netLastStatus() {
  return lastStatus;
}

PollStatus netPoll(const PollInput& in, PollOutput& out) {
  lastStatus = 0;
  if (baseUrl.isEmpty()) return PollStatus::Failed;
  netSyncClock();

  JsonDocument req;
  req["firmware"] = FW_VERSION;
  req["wifiRssi"] = WiFi.RSSI();
  int64_t uptime = esp_timer_get_time() / 1000000;
  req["uptimeS"] = (int32_t)(uptime > INT32_MAX ? INT32_MAX : uptime);
  JsonObject printer = req["printer"].to<JsonObject>();
  printer["connected"] = in.printerConnected;
  if (in.printerState) printer["state"] = in.printerState;
  if (in.printerError && in.printerError[0]) printer["error"] = in.printerError;
  JsonArray results = req["results"].to<JsonArray>();
  for (size_t i = 0; i < in.resultCount; i++) {
    JsonObject r = results.add<JsonObject>();
    r["jobId"] = in.results[i].jobId;
    r["outcome"] = in.results[i].outcome;
    if (in.results[i].detail[0]) r["detail"] = in.results[i].detail;
  }
  req["wantJob"] = in.wantJob;
  String body;
  serializeJson(req, body);
  // A repetição depois de a conexão cair não pede trabalho: a primeira pode já ter pegado um, que
  // o servidor passa para "conferir" quando o prazo vence. O próximo cupom vem na consulta seguinte.
  String retryBody;
  if (in.wantJob) {
    req["wantJob"] = false;
    serializeJson(req, retryBody);
  }

  String response;
  lastStatus = postJson(baseUrl + "/api/station/poll", body, bearer, response, in.wantJob ? &retryBody : nullptr);
  if (lastStatus == 401) return PollStatus::Unauthorized;
  if (lastStatus == 400) {
    LOGF("[net] consulta recusada: %s\n", response.c_str());
    return PollStatus::BadRequest;
  }
  if (lastStatus != 200) {
    if (lastStatus > 0) LOGF("[net] servidor respondeu %d\n", lastStatus);
    return PollStatus::Failed;
  }
  if (parsePoll(response, out)) return PollStatus::Ok;
  netDrop();  // resposta cortada: a conexão pode ter sobrado com lixo
  return PollStatus::Failed;
}

PairStatus netPair(const String& server, const String& code, String& token) {
  netSyncClock();
  JsonDocument req;
  req["code"] = code;
  req["firmware"] = FW_VERSION;
  String body;
  serializeJson(req, body);
  String response;
  lastStatus = postJson(netTrimUrl(server) + "/api/station/pair", body, "", response);
  netDrop();
  if (lastStatus == 403) return PairStatus::BadCode;
  if (lastStatus <= 0) return PairStatus::Unreachable;
  if (lastStatus != 200) return PairStatus::ServerError;
  JsonDocument doc;
  if (deserializeJson(doc, response)) return PairStatus::ServerError;
  const char* value = doc["token"] | "";
  if (strlen(value) < 16) return PairStatus::ServerError;
  token = value;
  return PairStatus::Ok;
}
