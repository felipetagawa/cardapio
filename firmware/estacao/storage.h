#pragma once
// Memória que sobrevive a falta de luz (Preferences, namespace "estacao").

#include <Arduino.h>

struct Settings {
  String ssid1, pass1, ssid2, pass2;
  String server;       // sem barra no fim
  String token;
  String printerAddr;  // "dc:0d:51:38:b7:a3,0" (endereço e tipo)
};

void storageBegin();
Settings storageLoad();
// Grava tudo da página de configuração. O token vai por último: sem ele a placa volta à configuração.
void storageSaveSetup(const Settings& s);
void storageClearToken();
void storageSavePrinterAddr(const String& addr);

// Recado para a próxima vez que a página de configuração abrir (lido uma vez só).
void storageSetNote(const String& note);
String storageTakeNote();
// Pedido para abrir a configuração depois de reiniciar (botão BOOT).
void storageRequestPortal();
bool storageTakePortalRequest();

// Rede onde o servidor respondeu por último (0 = loja, 1 = reserva): a placa volta por ela.
uint8_t storageWifiLast();
void storageSaveWifiLast(uint8_t which);

// Atualização. Os ids são "versão|sha256".
// fwTry: versão nova instalada e ainda não confirmada (se a placa voltar para outra, ela falhou).
// fwBad: versão para não baixar de novo; at = 0 para sempre, senão hora (epoch) da tentativa.
String storageFwTry();
void storageSetFwTry(const String& id);  // "" apaga
String storageFwBad(uint32_t& at);
void storageSetFwBad(const String& id, uint32_t at);  // "" apaga

// Anotação contra cupom em dobro. Cada função grava na hora.
enum JournalPhase : uint8_t { JOURNAL_NONE = 0, JOURNAL_STARTED = 1, JOURNAL_FINISHED = 2 };
struct Journal {
  int32_t jobId;
  uint8_t phase;
  String outcome;
  String detail;
};
Journal journalLoad();
// false: a memória não gravou. Aí o cupom não pode ser enviado.
bool journalStart(int32_t jobId);
void journalFinish(int32_t jobId, const char* outcome, const char* detail);
void journalClear();
