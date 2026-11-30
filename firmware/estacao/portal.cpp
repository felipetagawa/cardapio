#include "portal.h"

#include <DNSServer.h>
#include <WebServer.h>
#include <WiFi.h>
#include <esp_task_wdt.h>

#include <algorithm>
#include <vector>

#include "config.h"
#include "led.h"
#include "net.h"
#include "portal_page.h"

namespace {

struct Form {
  String ssid, pass, ssid2, pass2, server, code;
};

enum class Phase : uint8_t { Form, Testing, Done };

WebServer server(80);
DNSServer dns;
std::vector<PortalNet> nets;
Settings saved;
Form form;  // último envio; as senhas ficam só aqui e nunca voltam para a página
Phase phase = Phase::Form;
String message;  // erro ou recado no topo da página
bool messageIsError = false;
String homeUrl;
uint32_t lastActivity = 0;
uint32_t doneAt = 0;
volatile uint16_t lastReason = 0;

String digitsOnly(const String& s) {
  String out;
  for (size_t i = 0; i < s.length(); i++) {
    if (isdigit((unsigned char)s[i])) out += s[i];
  }
  return out;
}

const PortalNet* findNet(const String& ssid) {
  for (const PortalNet& n : nets) {
    if (n.ssid == ssid) return &n;
  }
  return nullptr;
}

void scanNetworks() {
  esp_task_wdt_reset();
  int16_t count = WiFi.scanNetworks();
  nets.clear();
  for (int16_t i = 0; i < count; i++) {
    String ssid = WiFi.SSID(i);
    if (ssid.isEmpty()) continue;
    PortalNet n{ssid, WiFi.RSSI(i), (int32_t)WiFi.channel(i), WiFi.encryptionType(i) == WIFI_AUTH_OPEN};
    auto same = std::find_if(nets.begin(), nets.end(), [&](const PortalNet& x) { return x.ssid == ssid; });
    if (same == nets.end()) nets.push_back(n);
    else if (n.rssi > same->rssi) *same = n;  // mesma rede em vários roteadores: fica o mais forte
  }
  WiFi.scanDelete();
  std::sort(nets.begin(), nets.end(), [](const PortalNet& a, const PortalNet& b) { return a.rssi > b.rssi; });
  if (nets.size() > 20) nets.resize(20);
  esp_task_wdt_reset();
  LOGF("[portal] %u redes encontradas\n", (unsigned)nets.size());
}

// Senha em branco = a mesma de antes para aquela rede, do último envio ou da memória, mas só
// com o mesmo endereço do servidor. Assim ninguém que entre na rede aberta de configuração
// consegue apontar a estação para outro servidor usando a senha do Wi-Fi que ela já sabe.
String knownPassword(const String& ssid, const String& server) {
  if (server == form.server) {
    if (ssid == form.ssid && form.pass.length()) return form.pass;
    if (ssid == form.ssid2 && form.pass2.length()) return form.pass2;
  }
  if (server == saved.server) {
    if (ssid == saved.ssid1) return saved.pass1;
    if (ssid == saved.ssid2) return saved.pass2;
  }
  return String();
}

// A memória tem senha para esta rede (o usuário pode achar que dá para deixar em branco).
bool savedPasswordFor(const String& ssid) {
  return (ssid == saved.ssid1 && saved.pass1.length()) || (ssid == saved.ssid2 && saved.pass2.length());
}

void serveFor(uint32_t ms) {
  uint32_t start = millis();
  do {
    server.handleClient();
    esp_task_wdt_reset();
    delay(10);
  } while (millis() - start < ms);
}

void onDisconnected(arduino_event_id_t, arduino_event_info_t info) {
  lastReason = info.wifi_sta_disconnected.reason;
}

String wifiError(const String& ssid, uint16_t reason) {
  switch (reason) {
    case WIFI_REASON_NO_AP_FOUND:
    case WIFI_REASON_NO_AP_FOUND_W_COMPATIBLE_SECURITY:
    case WIFI_REASON_NO_AP_FOUND_IN_AUTHMODE_THRESHOLD:
    case WIFI_REASON_NO_AP_FOUND_IN_RSSI_THRESHOLD:
      return "Não achei a rede \"" + ssid + "\". Confira o nome e se o roteador está ligado.";
    case WIFI_REASON_AUTH_FAIL:
    case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_MIC_FAILURE:
      return "Senha do Wi-Fi errada.";
    default:
      return "Não consegui entrar no Wi-Fi \"" + ssid + "\". Tente de novo com a estação mais perto do roteador.";
  }
}

bool joinWifi(const String& ssid, const String& pass, int32_t channel, String& err) {
  WiFi.disconnect();
  serveFor(200);
  lastReason = 0;  // depois do disconnect, que também avisa "desconectou"
  // Com o canal da procura a estação não varre os outros canais, e a rede da página não cai.
  WiFi.begin(ssid.c_str(), pass.c_str(), channel);
  uint32_t start = millis();
  while (millis() - start < WIFI_TRY_MS) {
    if (WiFi.status() == WL_CONNECTED) return true;
    serveFor(100);
  }
  err = wifiError(ssid, lastReason);
  LOGF("[portal] Wi-Fi falhou (motivo %u)\n", (unsigned)lastReason);
  return false;
}

String validate(const Form& f) {
  if (f.ssid.isEmpty()) return "Escolha a rede Wi-Fi da loja.";
  if (f.ssid.length() > 32 || f.ssid2.length() > 32) return "O nome da rede tem no máximo 32 letras.";
  if (f.pass.length() > 64 || f.pass2.length() > 64) return "A senha do Wi-Fi tem no máximo 64 letras.";
  bool https = f.server.startsWith("https://");
  if (!(https || f.server.startsWith("http://")) || f.server.length() <= (https ? 8u : 7u)) {
    return "Endereço do servidor inválido. Ele começa com https://";
  }
  if (f.server != saved.server) {
    // Endereço novo: a senha guardada não vale (ver knownPassword).
    if (f.pass.isEmpty() && savedPasswordFor(f.ssid)) return "O endereço do servidor mudou: digite a senha do Wi-Fi.";
    if (f.ssid2.length() && f.pass2.isEmpty() && savedPasswordFor(f.ssid2)) {
      return "O endereço do servidor mudou: digite a senha da rede reserva.";
    }
  }
  if (f.code.isEmpty()) {
    // Sem código só dá para trocar o Wi-Fi de uma estação que já está pareada com este servidor.
    if (saved.token.isEmpty() || f.server != saved.server) {
      return "Digite o código de 6 números que aparece no painel, na tela Impressora.";
    }
  } else if (f.code.length() != 6) {
    return "O código tem 6 números. Confira no painel.";
  }
  return String();
}

void fail(const String& text, bool clearCode) {
  message = text;
  messageIsError = true;
  phase = Phase::Form;
  if (clearCode) form.code = "";
  WiFi.disconnect();
  lastActivity = millis();
}

// Testa o Wi-Fi, pareia (se veio código) e só então grava tudo de uma vez.
void runTest() {
  lastActivity = millis();
  String err;
  const PortalNet* net = findNet(form.ssid);
  if (!joinWifi(form.ssid, form.pass, net ? net->channel : 0, err)) return fail(err, false);
  String token = saved.token;
  if (form.code.length()) {
    switch (netPair(form.server, form.code, token)) {
      case PairStatus::Ok: break;
      case PairStatus::BadCode: return fail("Código errado ou vencido: gere outro no painel.", true);
      case PairStatus::Unreachable:
        return fail("O Wi-Fi funcionou, mas o servidor não respondeu. Veja se a internet da loja está "
                    "funcionando e se o endereço do servidor está certo.", false);
      case PairStatus::ServerError:
        return fail("O servidor não aceitou o pedido (erro " + String(netLastStatus()) +
                    "). Confira o endereço do servidor ou tente de novo daqui a pouco.", false);
    }
  }
  Settings next = saved;
  next.ssid1 = form.ssid;
  next.pass1 = form.pass;
  next.ssid2 = form.ssid2;
  next.pass2 = form.ssid2.length() ? form.pass2 : String();
  next.server = form.server;
  next.token = token;
  storageSaveSetup(next);
  phase = Phase::Done;
  doneAt = millis();
  LOGF("[portal] configurado em \"%s\"\n", form.ssid.c_str());
}

void send(const String& body, bool refresh) {
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "text/html; charset=utf-8", portalPage(body, refresh));
}

void redirectHome() {
  server.sendHeader("Location", homeUrl);
  server.sendHeader("Cache-Control", "no-store");
  server.send(302, "text/plain", "");
}

void handleRoot() {
  lastActivity = millis();
  if (phase == Phase::Testing) return send(portalWaitBody(), true);
  if (phase == Phase::Done) return send(portalDoneBody(), false);
  PortalView v;
  v.nets = &nets;
  v.message = message;
  v.messageIsError = messageIsError;
  v.chosenSsid = form.ssid.length() ? form.ssid : saved.ssid1;
  v.code = form.code;
  v.ssid2 = form.ssid2.length() ? form.ssid2 : saved.ssid2;
  v.server = form.server.length() ? form.server : saved.server.length() ? saved.server : String(DEFAULT_SERVER_URL);
  v.hasSavedPass = saved.pass1.length() || form.pass.length();
  v.paired = saved.token.length() > 0;
  send(portalFormBody(v), false);
}

void handleSave() {
  lastActivity = millis();
  if (phase != Phase::Form) return redirectHome();
  Form f;
  String typed = server.arg("ssid_outra");
  typed.trim();
  f.ssid = typed.length() ? typed : server.arg("ssid");
  f.pass = server.arg("pass");
  f.ssid2 = server.arg("ssid2");
  f.ssid2.trim();
  f.pass2 = server.arg("pass2");
  f.server = netTrimUrl(server.arg("server"));
  f.code = digitsOnly(server.arg("code"));
  if (f.pass.isEmpty()) f.pass = knownPassword(f.ssid, f.server);
  if (f.pass2.isEmpty() && f.ssid2.length()) f.pass2 = knownPassword(f.ssid2, f.server);
  form = f;
  message = validate(f);
  messageIsError = message.length() > 0;
  if (!messageIsError) phase = Phase::Testing;
  redirectHome();
}

void handleScan() {
  lastActivity = millis();
  if (phase == Phase::Form) scanNetworks();
  redirectHome();
}

[[noreturn]] void restart() {
  delay(200);
  ESP.restart();
  for (;;) delay(1000);
}

}  // namespace

void portalRun(const Settings& s, const String& note) {
  saved = s;
  if (note.length()) message = note;
  ledSet(Led::Portal);
  LOGF("[portal] abrindo a rede %s\n", AP_SSID);

  // Procura as redes antes de abrir a nossa e usa o canal da rede da loja: assim a página
  // não cai quando a estação entra no Wi-Fi para testar.
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  scanNetworks();
  const PortalNet* home = findNet(saved.ssid1);
  int32_t channel = home ? home->channel : nets.empty() ? 1 : nets.front().channel;
  WiFi.onEvent(onDisconnected, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(AP_SSID, nullptr, channel);
  delay(200);
  IPAddress ip = WiFi.softAPIP();
  homeUrl = "http://" + ip.toString() + "/";
  dns.setErrorReplyCode(DNSReplyCode::NoError);
  dns.start(53, "*", ip);  // todo nome aponta para a placa: o iPhone abre a página sozinho

  server.on("/", HTTP_GET, handleRoot);
  server.on("/salvar", HTTP_POST, handleSave);
  server.on("/procurar", HTTP_GET, handleScan);
  server.on("/hotspot-detect.html", redirectHome);  // iPhone
  server.on("/generate_204", redirectHome);         // Android
  server.onNotFound(redirectHome);
  server.begin();
  lastActivity = millis();

  for (;;) {
    server.handleClient();
    if (phase == Phase::Testing) runTest();
    if (phase == Phase::Done && millis() - doneAt > 4000) restart();
    if (millis() - lastActivity > PORTAL_TIMEOUT_MS) {
      LOGF("[portal] 15 min sem uso: reiniciando\n");
      restart();
    }
    esp_task_wdt_reset();
    delay(5);
  }
}
