// Teste descartável de Bluetooth para a impressora térmica. Não faz parte do Cardapio.
// Uso:
//   bttest scan              -> lista aparelhos BLE por perto
//   bttest classic           -> lista aparelhos Bluetooth clássico por perto
//   bttest probe <nome|id>   -> conecta via BLE e lista serviços/características
//   bttest print <nome|id>   -> conecta via BLE e imprime "Hello" (ESC/POS)
// Env: SECS=segundos de busca (padrão 10), CHAR=UUID da característica para escrever
import Foundation
import CoreBluetooth
import IOBluetooth

setvbuf(stdout, nil, _IONBF, 0)
let argv = Array(CommandLine.arguments.dropFirst())
let mode = argv.first ?? "scan"
let target = argv.count > 1 ? argv[1] : nil
let env = ProcessInfo.processInfo.environment
let seconds = Double(env["SECS"] ?? "") ?? 10
let forcedChar = env["CHAR"].map { CBUUID(string: $0) }

// ESC @ (inicializa) + FS . (cancela modo chinês) + texto + avanço de papel
let defaultBytes: [UInt8] = [0x1B, 0x40, 0x1C, 0x2E] + Array("Hello Japa Pastel\n".utf8) + [0x0A, 0x0A, 0x0A]
// BYTES_FILE=caminho -> envia os bytes crus desse arquivo em vez do Hello
let helloBytes: [UInt8] = env["BYTES_FILE"].flatMap { FileManager.default.contents(atPath: $0) }.map { [UInt8]($0) } ?? defaultBytes
let chunkSize = Int(env["CHUNK"] ?? "") ?? 20
let chunkDelay = Double(env["DELAY_MS"] ?? "") .map { $0 / 1000 } ?? 0.08
let ignoredServices: Set<CBUUID> = [CBUUID(string: "1800"), CBUUID(string: "1801"), CBUUID(string: "180A")]

func props(_ p: CBCharacteristicProperties) -> String {
    var s: [String] = []
    if p.contains(.read) { s.append("read") }
    if p.contains(.write) { s.append("write") }
    if p.contains(.writeWithoutResponse) { s.append("writeNoResp") }
    if p.contains(.notify) { s.append("notify") }
    if p.contains(.indicate) { s.append("indicate") }
    return s.joined(separator: ",")
}

final class BLE: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    var cm: CBCentralManager!
    var seen = Set<UUID>()
    var peripheral: CBPeripheral?
    var pending = 0
    var writable: CBCharacteristic?
    var sendStart: Date?
    var done = false

    override init() {
        super.init()
        cm = CBCentralManager(delegate: self, queue: nil)
    }

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        switch c.state {
        case .poweredOn:
            print("Bluetooth ligado. Procurando BLE por \(Int(seconds))s...")
            c.scanForPeripherals(withServices: nil, options: nil)
        case .unauthorized:
            print("ERRO: sem permissão de Bluetooth (Ajustes > Privacidade e Segurança > Bluetooth).")
            done = true
        case .poweredOff:
            print("ERRO: o Bluetooth do Mac está desligado.")
            done = true
        case .unsupported:
            print("ERRO: BLE não suportado.")
            done = true
        default:
            print("Estado do Bluetooth: \(c.state.rawValue)")
        }
    }

    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral,
                        advertisementData ad: [String: Any], rssi: NSNumber) {
        let name = p.name ?? (ad[CBAdvertisementDataLocalNameKey] as? String) ?? "(sem nome)"
        if !seen.contains(p.identifier) {
            seen.insert(p.identifier)
            let svcs = ((ad[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? []).map { $0.uuidString }
            let conn = (ad[CBAdvertisementDataIsConnectable] as? NSNumber)?.boolValue ?? false
            print("  \(name) | sinal \(rssi) | conectável \(conn ? "sim" : "não") | serviços [\(svcs.joined(separator: ","))] | id \(p.identifier.uuidString)")
        }
        if mode != "scan", peripheral == nil, let t = target,
           name.localizedCaseInsensitiveContains(t) || p.identifier.uuidString.caseInsensitiveCompare(t) == .orderedSame {
            print("-> Conectando em \(name)...")
            peripheral = p
            c.stopScan()
            p.delegate = self
            c.connect(p, options: nil)
        }
    }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        print("-> Conectado. Lendo serviços...")
        p.discoverServices(nil)
    }

    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        print("ERRO ao conectar: \(error?.localizedDescription ?? "?")")
        done = true
    }

    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        print("-> Desconectado. \(error?.localizedDescription ?? "")")
        done = true
    }

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        let services = p.services ?? []
        if services.isEmpty { print("Nenhum serviço encontrado."); finish(); return }
        pending = services.count
        for s in services { p.discoverCharacteristics(nil, for: s) }
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        print("  Serviço \(s.uuid.uuidString)")
        for ch in s.characteristics ?? [] {
            print("    característica \(ch.uuid.uuidString) [\(props(ch.properties))]")
            if s.uuid == CBUUID(string: "180A"), ch.properties.contains(.read) { p.readValue(for: ch) }
            if env["NOTIFY"] != nil, s.uuid != CBUUID(string: "180A"),
               ch.properties.contains(.notify) || ch.properties.contains(.indicate) {
                p.setNotifyValue(true, for: ch)
            }
            let canWrite = ch.properties.contains(.write) || ch.properties.contains(.writeWithoutResponse)
            if let f = forcedChar {
                if ch.uuid == f { writable = ch }
            } else if writable == nil, canWrite, !ignoredServices.contains(s.uuid) {
                writable = ch
            }
        }
        pending -= 1
        if pending == 0 { finish() }
    }

    func finish() {
        guard mode == "print" else { done = true; return }
        guard let ch = writable, let p = peripheral else {
            print("ERRO: nenhuma característica de escrita encontrada.")
            done = true
            return
        }
        let noResp = ch.properties.contains(.writeWithoutResponse)
        let maxLen = p.maximumWriteValueLength(for: noResp ? .withoutResponse : .withResponse)
        let size = min(chunkSize, maxLen)
        print("-> Imprimindo \(helloBytes.count) bytes em \(ch.uuid.uuidString) (\(noResp ? "sem resposta" : "com resposta"), pedaços de \(size), máx \(maxLen))...")
        let chunks = stride(from: 0, to: helloBytes.count, by: size).map {
            Data(helloBytes[$0..<min($0 + size, helloBytes.count)])
        }
        sendStart = Date()
        for (i, chunk) in chunks.enumerated() {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * chunkDelay) {
                p.writeValue(chunk, for: ch, type: noResp ? .withoutResponse : .withResponse)
                if i == chunks.count - 1 {
                    let ms = Int(Date().timeIntervalSince(self.sendStart!) * 1000)
                    print("    último pedaço enviado +\(ms)ms")
                }
            }
        }
        let waitAfter = Double(env["WAIT_S"] ?? "") ?? 2
        DispatchQueue.main.asyncAfter(deadline: .now() + Double(chunks.count) * chunkDelay + waitAfter) {
            print("-> Enviado. Saiu papel?")
            self.cm.cancelPeripheralConnection(p)
            self.done = true
        }
    }

    func peripheral(_ p: CBPeripheral, didUpdateValueFor ch: CBCharacteristic, error: Error?) {
        guard let v = ch.value else { return }
        if ch.service?.uuid != CBUUID(string: "180A") {
            let ms = sendStart.map { Int(Date().timeIntervalSince($0) * 1000) } ?? -1
            print("    RESPOSTA \(ch.uuid.uuidString) +\(ms)ms: \(v.map { String(format: "%02X", $0) }.joined(separator: " "))")
            return
        }
        let text = String(data: v, encoding: .utf8) ?? v.map { String(format: "%02X", $0) }.joined(separator: " ")
        print("    info \(ch.uuid.uuidString): \(text)")
    }

    func peripheral(_ p: CBPeripheral, didWriteValueFor ch: CBCharacteristic, error: Error?) {
        if let e = error { print("ERRO na escrita: \(e.localizedDescription)") }
    }
}

final class Classic: NSObject, IOBluetoothDeviceInquiryDelegate {
    var inquiry: IOBluetoothDeviceInquiry!
    var done = false

    override init() {
        super.init()
        inquiry = IOBluetoothDeviceInquiry(delegate: self)
        inquiry.inquiryLength = UInt8(min(seconds, 30))
        inquiry.updateNewDeviceNames = true
    }

    func start() {
        let r = inquiry.start()
        if r != kIOReturnSuccess { print("ERRO na busca clássica: \(r)"); done = true }
        else { print("Procurando Bluetooth clássico por \(Int(min(seconds, 30)))s...") }
    }

    func describe(_ d: IOBluetoothDevice) -> String {
        let cod = d.classOfDevice
        let major = (cod >> 8) & 0x1F
        let kind = major == 0x06 ? "imagem/impressora" : "classe 0x\(String(major, radix: 16))"
        return "  \(d.name ?? "(sem nome)") | \(d.addressString ?? "?") | \(kind) | pareado \(d.isPaired() ? "sim" : "não")"
    }

    func deviceInquiryDeviceFound(_ sender: IOBluetoothDeviceInquiry!, device: IOBluetoothDevice!) {
        print(describe(device))
    }

    func deviceInquiryDeviceNameUpdated(_ sender: IOBluetoothDeviceInquiry!, device: IOBluetoothDevice!, devicesRemaining: UInt32) {
        print("  (nome atualizado)" + describe(device))
    }

    func deviceInquiryComplete(_ sender: IOBluetoothDeviceInquiry!, error: IOReturn, aborted: Bool) {
        print("Busca clássica terminou.")
        done = true
    }
}

var ble: BLE?
var classic: Classic?
if mode == "classic" {
    classic = Classic()
    classic?.start()
} else {
    ble = BLE()
}

let start = Date()
let limit = mode == "scan" || mode == "classic" ? seconds + 2 : seconds + 25
while Date().timeIntervalSince(start) < limit {
    if ble?.done == true || classic?.done == true { break }
    if mode != "scan", mode != "classic", let b = ble, b.peripheral == nil,
       Date().timeIntervalSince(start) > seconds {
        print("Não encontrei '\(target ?? "")' por BLE.")
        break
    }
    RunLoop.main.run(until: Date().addingTimeInterval(0.2))
}
if mode == "scan" { print("Total BLE: \(ble?.seen.count ?? 0)") }
