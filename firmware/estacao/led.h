#pragma once
// Luz da placa e botão BOOT. Uma tarefa própria pisca a luz e vigia o botão, mesmo
// quando o laço principal está ocupado (baixando atualização, procurando a impressora...).

#include <Arduino.h>

enum class Led : uint8_t {
  Ok,         // verde: tudo certo
  Portal,     // azul piscando: modo de configuração
  NoPrinter,  // amarela: sem impressora (ou sem papel)
  NoNet,      // vermelha: sem Wi-Fi ou sem servidor
  Updating,   // roxa: atualizando o programa
};

void ledBegin();
void ledSet(Led state);
// BOOT segurado por 5 s. Fica marcado até a placa reiniciar; a luz pisca azul a partir daí.
bool ledBootHeld();
// BOOT apertado agora. Reiniciar com ele apertado faz a placa entrar no modo de gravação.
bool ledBootPressed();
