#pragma once
// HTML da página de configuração (feita para o iPhone: letras e campos grandes, sem jargão).

#include <Arduino.h>

#include <vector>

struct PortalNet {
  String ssid;
  int32_t rssi;
  int32_t channel;
  bool open;
};

// O que a página do formulário mostra. As senhas nunca voltam para a página.
struct PortalView {
  const std::vector<PortalNet>* nets;
  String message;        // erro ou recado no topo ("" = nada)
  bool messageIsError;
  String chosenSsid;     // rede marcada
  String code;
  String ssid2;
  String server;
  bool hasSavedPass;     // mostra "pode deixar em branco"
  bool paired;           // já tem token: o código é opcional (só trocar o Wi-Fi)
};

String portalFormBody(const PortalView& v);
String portalWaitBody();
String portalDoneBody();
String portalPage(const String& body, bool refresh);
