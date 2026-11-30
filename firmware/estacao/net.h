#pragma once
// Wi-Fi, relógio e conversa com o servidor (pareamento e consulta).

#include <Arduino.h>
#include <NetworkClient.h>

#include "config.h"
#include "printer.h"
#include "storage.h"

struct PendingResult {
  int32_t jobId;
  char outcome[20];
  char detail[48];
};

struct PollInput {
  const PendingResult* results;
  size_t resultCount;
  bool printerConnected;
  const char* printerState;  // pode ser nullptr
  const char* printerError;  // "" quando não há
  bool wantJob;
};

struct FirmwareOffer {
  String version;
  String url;
  String sha256;
  uint32_t size;
};

struct PollOutput {
  uint32_t pollMs = DEFAULT_POLL_MS;
  bool hasJob = false;
  int32_t jobId = 0;
  uint8_t* job = nullptr;  // quem recebe libera com free()
  size_t jobLen = 0;
  bool hasConfig = false;
  PrinterConfig config{};
  bool hasFirmware = false;
  FirmwareOffer firmware;
};

enum class PollStatus : uint8_t { Ok, Unauthorized, BadRequest, Failed };
enum class PairStatus : uint8_t { Ok, BadCode, Unreachable, ServerError };

// Wi-Fi da loja com o reserva. wifiTick() alterna entre os dois e reinicia a placa depois
// de 10 min sem rede. Devolve se está conectado.
void wifiBegin(const Settings& s);
bool wifiTick();
// Resultado de cada consulta feita com Wi-Fi: reached = chegou ao servidor (qualquer resposta
// HTTP). Consultas sem resposta por 2 min trocam para a outra rede (internet da loja caiu).
void wifiServerResult(bool reached);

// Relógio pela internet (NTP). Espera até 10 s na primeira vez; depois segue em segundo plano.
void netSyncClock();

void netBegin(const String& server, const String& token);
PollStatus netPoll(const PollInput& in, PollOutput& out);
PairStatus netPair(const String& server, const String& code, String& token);
// Cliente certo para a URL (https com certificados embutidos, ou http para teste local).
NetworkClient& netClientFor(const String& url);
// Fecha a conexão mantida aberta entre as consultas.
void netDrop();
// Código HTTP da última chamada (negativo: não chegou ao servidor).
int netLastStatus();
// Endereço sem espaços nem barra no fim.
String netTrimUrl(String url);
