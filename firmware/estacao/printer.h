#pragma once
// Impressora MPT-II por BLE (NimBLE, papel de central).

#include <Arduino.h>

enum class PrintResult : uint8_t {
  Printed,        // respondeu ao GS r 1 e depois mostrou papel
  NotSentOff,     // nada enviado: desligada, longe ou sem resposta
  NotSentPaper,   // nada enviado: sem papel na checagem antes
  Uncertain,      // bytes enviados, sem confirmação
  PaperOutAfter,  // confirmou, mas o papel acabou no cupom
  Error,          // a escrita falhou antes de qualquer byte sair
  StorageError,   // a anotação "comecei" não gravou: nada enviado
};

struct PrinterConfig {
  char name[32];
  uint16_t chunkSize;
  uint16_t chunkDelayMs;
  uint32_t confirmTimeoutMs;
};

void printerBegin(const String& savedAddr);
void printerConfigure(const PrinterConfig& cfg);
// Reconecta com espera crescente e confere o papel de tempos em tempos. Pode bloquear
// até ~20 s (procura + conexão); chame quando não houver trabalho em andamento.
void printerTick();
bool printerConnected();
bool printerReady();             // conectada e com papel
const char* printerStateName();  // "ok" | "paper_out" | "off" | nullptr (ainda sem leitura)
const char* printerErrorText();  // último problema, ou "" quando não há

// Imprime um trabalho, com as anotações (journalStart/journalFinish) feitas aqui dentro.
PrintResult printJob(int32_t jobId, const uint8_t* data, size_t len);
const char* printOutcome(PrintResult r);
const char* printDetail(PrintResult r);

// Byte de DLE EOT 4. Semântica Epson, ainda não confirmada com papel acabando nesta
// impressora: se o teste mostrar outra coisa, é só mudar estas duas funções.
bool isStatusByte(uint8_t b);
bool isPaperEnd(uint8_t status);
