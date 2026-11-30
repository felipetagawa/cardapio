#include "portal_page.h"

#include <WiFi.h>

#include "config.h"

namespace {

const char PAGE_HEAD[] PROGMEM = R"HTML(<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Impressora da Japa</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#fff7ed;color:#1c1917;font:18px/1.45 -apple-system,system-ui,sans-serif}
main{max-width:480px;margin:0 auto;padding:20px 16px 48px}
h1{font-size:27px;line-height:1.2;margin:6px 0 6px}
p{margin:0 0 14px}
.sub{color:#57534e}
label{display:block;font-weight:600;margin:20px 0 6px}
input,select{display:block;width:100%;font:inherit;font-size:20px;padding:14px;border:2px solid #d6d3d1;border-radius:12px;background:#fff;color:inherit;-webkit-appearance:none;appearance:none}
input:focus,select:focus{border-color:#ea580c;outline:none}
.check{display:flex;align-items:center;gap:10px;font-weight:400;margin-top:10px}
.check input{width:24px;height:24px;padding:0;-webkit-appearance:checkbox;appearance:checkbox}
small{display:block;color:#78716c;font-size:16px;margin-top:6px}
details{margin-top:20px;border:2px solid #e7e5e4;border-radius:12px;padding:14px;background:#fff}
summary{font-weight:600;cursor:pointer}
details label:first-of-type{margin-top:12px}
button{display:block;width:100%;margin-top:28px;font:inherit;font-size:21px;font-weight:700;padding:17px;border:0;border-radius:14px;background:#ea580c;color:#fff}
a.again{display:block;margin-top:10px;color:#9a3412;font-size:17px}
.msg{padding:14px 16px;border-radius:12px;font-weight:600;margin:14px 0}
.err{background:#fee2e2;border:2px solid #dc2626;color:#7f1d1d}
.note{background:#fef9c3;border:2px solid #ca8a04;color:#713f12}
.wait{background:#e0f2fe;border:2px solid #0284c7;color:#0c4a6e;font-size:20px}
.ok{background:#dcfce7;border:2px solid #16a34a;color:#14532d;font-size:23px;text-align:center;padding:22px}
footer{margin-top:36px;color:#a8a29e;font-size:14px}
</style>)HTML";

String esc(const String& s) {
  String out;
  out.reserve(s.length() + 8);
  for (size_t i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '&') out += "&amp;";
    else if (c == '<') out += "&lt;";
    else if (c == '>') out += "&gt;";
    else if (c == '"') out += "&quot;";
    else if (c == '\'') out += "&#39;";
    else out += c;
  }
  return out;
}

const char* signalText(int32_t rssi) {
  if (rssi >= -60) return "sinal forte";
  if (rssi >= -72) return "sinal bom";
  return "sinal fraco";
}

bool listed(const std::vector<PortalNet>& nets, const String& ssid) {
  for (const PortalNet& n : nets) {
    if (n.ssid == ssid) return true;
  }
  return false;
}

}  // namespace

String portalFormBody(const PortalView& v) {
  const std::vector<PortalNet>& nets = *v.nets;
  String b;
  b += F("<p class=\"sub\">Conecte a estação ao Wi-Fi da loja e digite o código que aparece no painel, na tela Impressora.</p>");
  if (v.message.length()) {
    b += v.messageIsError ? F("<div class=\"msg err\">") : F("<div class=\"msg note\">");
    b += esc(v.message);
    b += F("</div>");
  }

  // Rede: lista da procura, ou o nome digitado (rede escondida ou fora da lista).
  bool typed = v.chosenSsid.length() && !listed(nets, v.chosenSsid);
  b += F("<form method=\"post\" action=\"/salvar\"><label for=\"ssid\">Rede Wi-Fi da loja</label><select id=\"ssid\" name=\"ssid\">");
  for (const PortalNet& n : nets) {
    b += F("<option value=\"");
    b += esc(n.ssid);
    b += n.ssid == v.chosenSsid ? F("\" selected>") : F("\">");
    b += esc(n.ssid);
    b += F(" · ");
    b += signalText(n.rssi);
    if (n.open) b += F(" · aberta");
    b += F("</option>");
  }
  b += F("<option value=\"\">Outra rede (digitar o nome)</option></select>"
         "<a class=\"again\" href=\"/procurar\">Procurar redes de novo</a>");
  b += typed || nets.empty() ? F("<details open>") : F("<details>");
  b += F("<summary>A rede não aparece?</summary><label for=\"ssid_outra\">Nome da rede</label>"
         "<input id=\"ssid_outra\" name=\"ssid_outra\" maxlength=\"32\" autocapitalize=\"none\" autocorrect=\"off\" value=\"");
  if (typed) b += esc(v.chosenSsid);
  b += F("\"></details>");

  // Senha, com "mostrar" para conferir o que foi digitado no celular.
  b += F("<label for=\"pass\">Senha do Wi-Fi</label>"
         "<input id=\"pass\" name=\"pass\" type=\"password\" maxlength=\"64\" autocomplete=\"off\" autocapitalize=\"none\" autocorrect=\"off\">"
         "<label class=\"check\"><input type=\"checkbox\" "
         "onclick=\"var p=document.getElementById('pass');p.type=this.checked?'text':'password'\">Mostrar a senha</label>");
  if (v.hasSavedPass) b += F("<small>Se for a mesma rede de antes, pode deixar em branco.</small>");

  // Código do painel.
  b += F("<label for=\"code\">Código do painel</label>"
         "<input id=\"code\" name=\"code\" inputmode=\"numeric\" pattern=\"[0-9]*\" maxlength=\"6\" autocomplete=\"one-time-code\" placeholder=\"6 números\" value=\"");
  b += esc(v.code);
  b += F("\"><small>No painel: Impressora, Configurar a estação.");
  if (v.paired) b += F(" Para só trocar o Wi-Fi, deixe em branco.");
  b += F("</small>");

  // Wi-Fi reserva e endereço do servidor, fechados.
  b += F("<details><summary>Wi-Fi reserva (opcional)</summary>"
         "<small>Por exemplo, o roteador do celular. Se o Wi-Fi ou a internet da loja cair, a estação "
         "passa para ela e volta sozinha depois.</small>"
         "<label for=\"ssid2\">Nome da rede reserva</label>"
         "<input id=\"ssid2\" name=\"ssid2\" maxlength=\"32\" autocapitalize=\"none\" autocorrect=\"off\" value=\"");
  b += esc(v.ssid2);
  b += F("\"><label for=\"pass2\">Senha da rede reserva</label>"
         "<input id=\"pass2\" name=\"pass2\" type=\"password\" maxlength=\"64\" autocomplete=\"off\"></details>");
  b += v.server.length() ? F("<details>") : F("<details open>");
  b += F("<summary>Endereço do servidor</summary><label for=\"server\">Endereço</label>"
         "<input id=\"server\" name=\"server\" type=\"url\" inputmode=\"url\" autocapitalize=\"none\" autocorrect=\"off\" placeholder=\"https://\" value=\"");
  b += esc(v.server);
  b += F("\"><small>Normalmente não precisa mexer.</small></details>"
         "<button type=\"submit\">Salvar e conectar</button></form>");
  return b;
}

String portalWaitBody() {
  return F("<div class=\"msg wait\">Conectando ao Wi-Fi e ao servidor. Pode levar até meio minuto. "
           "Não feche esta tela.</div>");
}

String portalDoneBody() {
  return F("<div class=\"msg ok\">Pronto! A luz vai ficar verde.</div>"
           "<p>A estação vai reiniciar agora. Pode voltar o celular para o Wi-Fi da loja.</p>");
}

String portalPage(const String& body, bool refresh) {
  String html = FPSTR(PAGE_HEAD);
  if (refresh) html += F("<meta http-equiv=\"refresh\" content=\"2;url=/\">");
  html += F("</head><body><main><h1>Impressora da Japa</h1>");
  html += body;
  html += F("<footer>Estação " FW_VERSION " · ");
  html += WiFi.macAddress();
  html += F("</footer></main></body></html>");
  return html;
}
