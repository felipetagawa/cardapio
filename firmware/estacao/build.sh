#!/usr/bin/env bash
# Programa da estação de impressão (ESP32-S3).
#
#   ./firmware/estacao/build.sh build          compila, copia para public/firmware e atualiza lib/printing/firmware.ts
#   ./firmware/estacao/build.sh flash <porta>  compila e grava pelo cabo USB (ex.: /dev/cu.usbmodem1101), sem publicar
#   ./firmware/estacao/build.sh monitor <porta> mostra o que a placa escreve (Ctrl+C para sair)
#
# Instala sozinho o core e as bibliotecas nas versões abaixo, se faltarem.
set -euo pipefail

CORE_VERSION="3.3.13"
NIMBLE_VERSION="2.3.9"
ARDUINOJSON_VERSION="7.4.3"
INDEX_URL="https://espressif.github.io/arduino-esp32/package_esp32_index.json"
# app3M_fat9M_16MB: duas metades de 3 MB para o programa (atualização pelo ar).
FQBN="esp32:esp32:esp32s3:PSRAM=opi,FlashSize=16M,PartitionScheme=app3M_fat9M_16MB,CDCOnBoot=cdc"
MAX_APP_BYTES=3145728

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
BUILD="$HERE/build"
VERSION="$(sed -n 's/^#define FW_VERSION "\([^"]*\)".*/\1/p' "$HERE/config.h")"

die() { echo "erro: $*" >&2; exit 1; }

[ -n "$VERSION" ] || die "não achei FW_VERSION em config.h"
command -v arduino-cli >/dev/null || die "instale o arduino-cli: brew install arduino-cli"

installed_core() { arduino-cli core list | awk '$1 == "esp32:esp32" { print $2 }'; }
installed_lib() { arduino-cli lib list | awk -v name="$1" '$1 == name { print $2 }'; }

ensure_toolchain() {
  if [ "$(installed_core)" != "$CORE_VERSION" ]; then
    arduino-cli core update-index --additional-urls "$INDEX_URL"
    arduino-cli core install "esp32:esp32@$CORE_VERSION" --additional-urls "$INDEX_URL"
  fi
  [ "$(installed_lib NimBLE-Arduino)" = "$NIMBLE_VERSION" ] || arduino-cli lib install "NimBLE-Arduino@$NIMBLE_VERSION"
  [ "$(installed_lib ArduinoJson)" = "$ARDUINOJSON_VERSION" ] || arduino-cli lib install "ArduinoJson@$ARDUINOJSON_VERSION"
}

file_size() { wc -c < "$1" | tr -d ' '; }

# Só compila (em firmware/estacao/build). Não mexe no que o site publica.
compile() {
  ensure_toolchain
  rm -f "$BUILD/estacao.ino.bin"
  arduino-cli compile --fqbn "$FQBN" --output-dir "$BUILD" --warnings default "$HERE"
  [ -f "$BUILD/estacao.ino.bin" ] || die "a compilação não gerou $BUILD/estacao.ino.bin"
  APP_SIZE="$(file_size "$BUILD/estacao.ino.bin")"
  [ "$APP_SIZE" -lt "$MAX_APP_BYTES" ] || die "programa com $APP_SIZE bytes não cabe em 3 MB"
}

# Compila e publica: copia para public/firmware e atualiza lib/printing/firmware.ts.
build() {
  compile
  local app="$BUILD/estacao.ino.bin"
  local size="$APP_SIZE"
  local out_dir="$ROOT/public/firmware"
  local out="$out_dir/estacao-$VERSION.bin"
  mkdir -p "$out_dir"
  # Só a versão atual fica publicada: é a única que o servidor oferece.
  find "$out_dir" -maxdepth 1 -name 'estacao-*.bin' ! -name "estacao-$VERSION.bin" -delete
  cp "$app" "$out"
  node "$ROOT/scripts/firmware-manifest.mjs" "$VERSION" "$out"
  echo "ok: $out ($size bytes). Publique o site para as estações receberem a versão $VERSION."
}

flash() {
  local port="${1:-}"
  [ -n "$port" ] || die "informe a porta, ex.: $0 flash /dev/cu.usbmodem1101 (ls /dev/cu.usb*)"
  compile  # sempre o código de agora; a publicação (build) é outro passo
  arduino-cli upload --fqbn "$FQBN" --port "$port" --input-dir "$BUILD" "$HERE"
}

monitor() {
  local port="${1:-}"
  [ -n "$port" ] || die "informe a porta, ex.: $0 monitor /dev/cu.usbmodem1101"
  arduino-cli monitor --port "$port" --config baudrate=115200
}

case "${1:-}" in
  build) build ;;
  flash) flash "${2:-}" ;;
  monitor) monitor "${2:-}" ;;
  *) die "uso: $0 build | flash <porta> | monitor <porta>" ;;
esac
