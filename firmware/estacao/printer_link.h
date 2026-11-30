#pragma once
// Conexão BLE com a impressora (NimBLE, papel de central): procura, conecta, assina as
// respostas e escreve. printer.cpp decide o que mandar e o que as respostas querem dizer.

#include <Arduino.h>

void linkBegin();
// Procura (até 10 s) pelo endereço salvo ou pelo nome e conecta. Deu certo: savedAddr passa a
// ser o endereço achado ("aa:bb:cc:dd:ee:ff,tipo"). Não deu: why diz o motivo.
bool linkConnect(const char* name, String& savedAddr, const char*& why);
bool linkAlive();
void linkDrop();
// Maior escrita que cabe num pacote (MTU - 3). Maior que isso viraria escrita longa, que a
// impressora pode cortar sem avisar.
size_t linkMaxWrite();
enum class WriteResult : uint8_t {
  Ok,
  NotSent,  // certeza de que nada chegou à impressora
  Unknown,  // pode ter chegado (escrita com resposta que falhou)
};
// Escrita sem resposta que falha não sai do rádio (o NimBLE recusa o pacote inteiro), então
// pode ser repetida. Escrita com resposta que falha pode ter chegado: nunca é repetida.
WriteResult linkWrite(const uint8_t* data, size_t len);

// Respostas da impressora. linkRxMark() é a posição de agora; linkRxNext() entrega o próximo
// byte que chegou depois de pos (e avança pos).
uint32_t linkRxMark();
bool linkRxNext(uint32_t& pos, uint8_t& out);
uint32_t linkRxOther();  // bytes que chegaram por outros canais (só para o registro)
