#include "printer_link.h"

#include <NimBLEDevice.h>
#include <esp_task_wdt.h>

#include "config.h"

namespace {

// ---------- Respostas (notify) ----------
// Anel pequeno escrito pela tarefa do NimBLE. rxTotal conta os bytes desde que a placa
// ligou; quem lê guarda a posição de onde quer começar e só vê o que chegou depois.
//
// Todas as características que notificam são assinadas, mas quando o 2AF0 existe (onde a
// MPT-II respondeu no teste) só ele conta como resposta: outro canal que devolvesse o eco dos
// bytes enviados pareceria a confirmação do GS r 1. Os outros ficam só contados no registro.
constexpr uint32_t RING_SIZE = 64;  // potência de 2: o índice continua certo quando rxTotal dá a volta
uint8_t ring[RING_SIZE];
bool ringPrimary[RING_SIZE];
uint32_t rxTotal = 0;
uint32_t rxOther = 0;
uint16_t primaryHandle = 0;
bool havePrimary = false;
portMUX_TYPE ringMux = portMUX_INITIALIZER_UNLOCKED;

void onNotify(NimBLERemoteCharacteristic* chr, uint8_t* data, size_t len, bool) {
  uint16_t handle = chr->getHandle();
  portENTER_CRITICAL(&ringMux);
  bool primary = havePrimary && handle == primaryHandle;
  for (size_t i = 0; i < len; i++) {
    ring[(rxTotal + i) % RING_SIZE] = data[i];
    ringPrimary[(rxTotal + i) % RING_SIZE] = primary;
  }
  rxTotal += len;
  if (!primary) rxOther += len;
  portEXIT_CRITICAL(&ringMux);
}

void setPrimary(uint16_t handle, bool on) {
  portENTER_CRITICAL(&ringMux);
  primaryHandle = handle;
  havePrimary = on;
  portEXIT_CRITICAL(&ringMux);
}

// ---------- Conexão ----------
NimBLEClient* client = nullptr;
NimBLERemoteCharacteristic* writer = nullptr;
volatile bool linkDropped = false;
bool linked = false;

class ClientCallbacks : public NimBLEClientCallbacks {
  void onDisconnect(NimBLEClient*, int reason) override {
    linkDropped = true;
    LOGF("[ble] desconectou (motivo %d)\n", reason);
  }
} clientCallbacks;

// Procura pelo endereço salvo ou pelo nome. Achou o salvo: para na hora. Só pelo nome
// (impressora trocada): usa o de sinal mais forte quando a procura termina.
struct ScanFound {
  const char* name = "";
  bool haveSaved = false;
  NimBLEAddress saved;
  bool foundSaved = false;
  bool foundByName = false;
  NimBLEAddress byName;
  int byNameRssi = -128;
} scanFound;

class ScanCallbacks : public NimBLEScanCallbacks {
  bool matchSaved(const NimBLEAdvertisedDevice* dev) {
    if (!scanFound.haveSaved || dev->getAddress() != scanFound.saved) return false;
    scanFound.foundSaved = true;
    NimBLEDevice::getScan()->stop();
    return true;
  }
  // Primeiro anúncio: o endereço salvo já basta, sem esperar a resposta com o nome.
  void onDiscovered(const NimBLEAdvertisedDevice* dev) override {
    matchSaved(dev);
  }
  // Com a resposta da procura (onde vem o nome).
  void onResult(const NimBLEAdvertisedDevice* dev) override {
    if (matchSaved(dev)) return;
    if (!dev->haveName() || dev->getName() != scanFound.name) return;
    if (!scanFound.foundByName || dev->getRSSI() > scanFound.byNameRssi) {
      scanFound.byName = dev->getAddress();
      scanFound.byNameRssi = dev->getRSSI();
      scanFound.foundByName = true;
    }
    if (!scanFound.haveSaved) NimBLEDevice::getScan()->stop();
  }
} scanCallbacks;

bool parseAddr(const String& text, NimBLEAddress& out) {
  int comma = text.indexOf(',');
  if (comma != 17) return false;
  out = NimBLEAddress(std::string(text.substring(0, comma).c_str()), (uint8_t)text.substring(comma + 1).toInt());
  return !out.isNull();
}

String formatAddr(const NimBLEAddress& a) {
  return String(a.toString().c_str()) + "," + String(a.getType());
}

bool findPrinter(const char* name, const String& savedAddr, NimBLEAddress& target) {
  scanFound = ScanFound();
  scanFound.name = name;
  scanFound.haveSaved = parseAddr(savedAddr, scanFound.saved);
  NimBLEScan* scan = NimBLEDevice::getScan();
  // Com repetidos: se a primeira resposta com o nome se perder, a próxima ainda conta.
  scan->setScanCallbacks(&scanCallbacks, true);
  scan->setActiveScan(true);  // o nome vem na resposta da procura
  scan->setInterval(100);
  scan->setWindow(60);  // deixa tempo de rádio para o Wi-Fi
  esp_task_wdt_reset();
  scan->getResults(BLE_SCAN_MS, false);
  scan->clearResults();
  esp_task_wdt_reset();
  if (scanFound.foundSaved) target = scanFound.saved;
  else if (scanFound.foundByName) target = scanFound.byName;
  else return false;
  return true;
}

bool ignoredService(const NimBLEUUID& uuid) {
  // GAP, GATT (aviso de serviço mudado) e bateria podem notificar coisas que não são respostas.
  return uuid == NimBLEUUID((uint16_t)0x1800) || uuid == NimBLEUUID((uint16_t)0x1801) ||
         uuid == NimBLEUUID((uint16_t)0x180F);
}

// Assina o 2AF0 (onde a MPT-II responde) e toda outra característica que notifica.
int subscribeAll() {
  setPrimary(0, false);
  const NimBLEUUID primaryUuid(CHR_2AF0);
  int count = 0;
  esp_task_wdt_reset();
  for (NimBLERemoteService* svc : client->getServices(true)) {
    if (ignoredService(svc->getUUID())) continue;
    esp_task_wdt_reset();
    for (NimBLERemoteCharacteristic* chr : svc->getCharacteristics(true)) {
      esp_task_wdt_reset();  // cada assinatura espera a impressora (até 30 s se ela sumir)
      bool ok = false;
      if (chr->canNotify()) ok = chr->subscribe(true, onNotify);
      else if (chr->canIndicate()) ok = chr->subscribe(false, onNotify);
      else continue;
      if (ok) count++;
      if (ok && chr->getUUID() == primaryUuid) setPrimary(chr->getHandle(), true);
      LOGF("[ble] respostas %s: %s\n", chr->getUUID().toString().c_str(), ok ? "ok" : "falhou");
    }
  }
  esp_task_wdt_reset();
  LOGF("[ble] canal de respostas: %s\n", havePrimary ? "2AF0" : "qualquer um");
  return count;
}

// Ordem de preferência do canal de escrita (testada em 30/11).
NimBLERemoteCharacteristic* pickWriter() {
  static const char* const order[][2] = {{SVC_MAIN, CHR_MAIN}, {SVC_18F0, CHR_2AF1}, {SVC_ISSC, CHR_ISSC}};
  for (const auto& pair : order) {
    NimBLERemoteService* svc = client->getService(pair[0]);
    NimBLERemoteCharacteristic* chr = svc ? svc->getCharacteristic(pair[1]) : nullptr;
    if (chr && (chr->canWriteNoResponse() || chr->canWrite())) return chr;
  }
  return nullptr;
}

}  // namespace

void linkBegin() {
  NimBLEDevice::init("");
  NimBLEDevice::setPower(9);
}

bool linkConnect(const char* name, String& savedAddr, const char*& why) {
  NimBLEAddress target;
  if (!findPrinter(name, savedAddr, target)) {
    why = "impressora não encontrada";
    return false;
  }
  if (!client) {
    client = NimBLEDevice::createClient();
    if (!client) {
      why = "sem memória para o Bluetooth";
      return false;
    }
    client->setClientCallbacks(&clientCallbacks, false);
    client->setConnectTimeout(BLE_CONNECT_TIMEOUT_MS);
  }
  linkDropped = false;
  esp_task_wdt_reset();
  if (!client->connect(target, true, false, true)) {
    why = "não conectou na impressora";
    return false;
  }
  esp_task_wdt_reset();
  int replies = subscribeAll();
  writer = pickWriter();
  if (!writer || replies == 0) {
    why = writer ? "impressora sem canal de resposta" : "impressora sem canal de escrita";
    writer = nullptr;
    client->disconnect();
    return false;
  }
  linked = true;
  savedAddr = formatAddr(target);
  LOGF("[ble] conectada %s, MTU %u, escrita %s\n", savedAddr.c_str(), client->getMTU(),
       writer->getUUID().toString().c_str());
  return true;
}

bool linkAlive() {
  return linked && client && writer && client->isConnected() && !linkDropped;
}

void linkDrop() {
  if (client && client->isConnected()) client->disconnect();
  linked = false;
  writer = nullptr;  // o NimBLE apaga os atributos na próxima conexão
}

size_t linkMaxWrite() {
  uint16_t mtu = client ? client->getMTU() : 0;
  return mtu > 23 ? mtu - 3 : 20;
}

WriteResult linkWrite(const uint8_t* data, size_t len) {
  if (!linkAlive()) return WriteResult::NotSent;
  if (!writer->canWriteNoResponse()) {
    // Com resposta: a falha pode ser só a resposta que não voltou. Repetir duplicaria bytes.
    return writer->writeValue(data, len, true) ? WriteResult::Ok : WriteResult::Unknown;
  }
  for (int attempt = 0; attempt < 3; attempt++) {
    if (writer->writeValue(data, len, false)) return WriteResult::Ok;
    delay(30);
    if (!linkAlive()) break;
  }
  return WriteResult::NotSent;
}

uint32_t linkRxMark() {
  portENTER_CRITICAL(&ringMux);
  uint32_t v = rxTotal;
  portEXIT_CRITICAL(&ringMux);
  return v;
}

bool linkRxNext(uint32_t& pos, uint8_t& out) {
  bool got = false;
  portENTER_CRITICAL(&ringMux);
  if (rxTotal - pos > RING_SIZE) pos = rxTotal - RING_SIZE;  // o anel já passou por cima
  while (!got && pos != rxTotal) {
    uint32_t i = pos++ % RING_SIZE;
    if (havePrimary && !ringPrimary[i]) continue;
    out = ring[i];
    got = true;
  }
  portEXIT_CRITICAL(&ringMux);
  return got;
}

uint32_t linkRxOther() {
  portENTER_CRITICAL(&ringMux);
  uint32_t v = rxOther;
  portEXIT_CRITICAL(&ringMux);
  return v;
}
