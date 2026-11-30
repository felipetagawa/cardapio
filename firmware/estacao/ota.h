#pragma once
// Atualização pelo ar. A versão nova vai para a outra metade da memória, é conferida pelo
// SHA-256 antes de ser ativada e só fica de vez depois da primeira consulta boa ao servidor.

#include <Arduino.h>

#include "net.h"

// Na partida: descobre se esta é uma versão nova ainda em teste.
void otaBootCheck();
// Primeira consulta boa: a versão nova fica de vez.
void otaServerOk();
// Versão nova sem consulta boa em 5 min: volta para a anterior (reinicia).
void otaTick();
// Baixa, confere e instala. Só volta se falhar; deu certo, reinicia.
void otaRun(const FirmwareOffer& offer);
bool otaBusy();
