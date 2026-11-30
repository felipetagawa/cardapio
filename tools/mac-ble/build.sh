#!/bin/bash
# Compila o teste Bluetooth (bttest) e monta build/BTTeste.app, assinado ad hoc.
# Rode o app SEMPRE com `open` (ex.: open -W -n build/BTTeste.app --args scan), para o macOS
# pedir a permissão de Bluetooth para o próprio app. Pelo binário direto, num terminal, o TCC derruba o processo.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf build
mkdir -p build
swiftc -O bttest.swift -o build/bttest -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker Info.plist
APP=build/BTTeste.app
mkdir -p "$APP/Contents/MacOS"
cp build/bttest "$APP/Contents/MacOS/bttest"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleIdentifier</key>
    <string>local.bttest</string>
    <key>CFBundleName</key>
    <string>bttest</string>
    <key>CFBundleExecutable</key>
    <string>bttest</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>LSBackgroundOnly</key>
    <true/>
    <key>NSBluetoothAlwaysUsageDescription</key>
    <string>Teste da impressora térmica por Bluetooth.</string>
</dict>
</plist>
PLIST
codesign --force -s - "$APP"
echo "Pronto: $(pwd)/$APP"
