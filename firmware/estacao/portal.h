#pragma once
// Modo de configuração: rede aberta "Japa-Impressora" com uma página só, em português.
// Testa o Wi-Fi, pareia com o código do painel, grava e reinicia.

#include <Arduino.h>

#include "storage.h"

// Não volta: reinicia a placa quando dá certo ou depois de 15 min sem uso.
[[noreturn]] void portalRun(const Settings& saved, const String& note);
