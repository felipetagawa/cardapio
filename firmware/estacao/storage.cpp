#include "storage.h"

#include <Preferences.h>

// Preferences grava (nvs_commit) a cada put: cada chamada abaixo já está salva quando retorna.
static Preferences prefs;

static String readString(const char* key) {
  return prefs.isKey(key) ? prefs.getString(key, "") : String();
}

void storageBegin() {
  prefs.begin("estacao", false);
}

Settings storageLoad() {
  Settings s;
  s.ssid1 = readString("ssid1");
  s.pass1 = readString("pass1");
  s.ssid2 = readString("ssid2");
  s.pass2 = readString("pass2");
  s.server = readString("server");
  s.token = readString("token");
  s.printerAddr = readString("printerAddr");
  return s;
}

void storageSaveSetup(const Settings& s) {
  prefs.putString("ssid1", s.ssid1);
  prefs.putString("pass1", s.pass1);
  prefs.putString("ssid2", s.ssid2);
  prefs.putString("pass2", s.pass2);
  prefs.putString("server", s.server);
  prefs.putString("token", s.token);
}

void storageClearToken() {
  prefs.remove("token");
}

void storageSavePrinterAddr(const String& addr) {
  if (readString("printerAddr") != addr) prefs.putString("printerAddr", addr);
}

void storageSetNote(const String& note) {
  prefs.putString("note", note);
}

String storageTakeNote() {
  String note = readString("note");
  if (note.length()) prefs.remove("note");
  return note;
}

void storageRequestPortal() {
  prefs.putUChar("portal", 1);
}

bool storageTakePortalRequest() {
  if (!prefs.isKey("portal")) return false;
  prefs.remove("portal");
  return true;
}

uint8_t storageWifiLast() {
  return prefs.getUChar("wifiLast", 0);
}

void storageSaveWifiLast(uint8_t which) {
  if (storageWifiLast() != which) prefs.putUChar("wifiLast", which);
}

String storageFwTry() {
  return readString("fwTry");
}

void storageSetFwTry(const String& id) {
  if (id.isEmpty()) {
    if (prefs.isKey("fwTry")) prefs.remove("fwTry");
  } else {
    prefs.putString("fwTry", id);
  }
}

String storageFwBad(uint32_t& at) {
  at = prefs.getULong("fwBadAt", 0);
  return readString("fwBad");
}

void storageSetFwBad(const String& id, uint32_t at) {
  if (id.isEmpty()) {
    if (prefs.isKey("fwBad")) prefs.remove("fwBad");
    return;
  }
  prefs.putULong("fwBadAt", at);
  prefs.putString("fwBad", id);
}

// Anotação. A ordem das gravações importa: se a luz cair entre duas delas, o que fica
// gravado nunca faz a placa reimprimir sozinha (no pior caso o cupom vira "conferir").
Journal journalLoad() {
  Journal j{0, JOURNAL_NONE, String(), String()};
  uint8_t phase = prefs.getUChar("phase", JOURNAL_NONE);
  int32_t id = prefs.getInt("jobId", 0);
  if ((phase != JOURNAL_STARTED && phase != JOURNAL_FINISHED) || id < 1) return j;
  j.jobId = id;
  j.phase = phase;
  j.outcome = readString("outcome");
  j.detail = readString("detail");
  return j;
}

// Fica pronta antes do primeiro byte ir para a impressora. O id vai antes da etapa: um
// trabalho novo só começa com a anotação limpa (etapa 0), então um corte no meio deixa
// "nenhum" e nada foi enviado ainda. Se a gravação falhar, quem chama não envia o cupom.
bool journalStart(int32_t jobId) {
  if (prefs.putInt("jobId", jobId) != sizeof(int32_t)) return false;
  return prefs.putUChar("phase", JOURNAL_STARTED) == sizeof(uint8_t);
}

// Resultado antes da etapa: um corte no meio deixa "comecei", que vira "uncertain".
void journalFinish(int32_t jobId, const char* outcome, const char* detail) {
  prefs.putInt("jobId", jobId);
  prefs.putString("outcome", outcome);
  prefs.putString("detail", detail ? detail : "");
  prefs.putUChar("phase", JOURNAL_FINISHED);
}

// Só depois que o servidor confirmou o recebimento (consulta com 200).
void journalClear() {
  prefs.putUChar("phase", JOURNAL_NONE);
}
