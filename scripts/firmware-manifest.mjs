#!/usr/bin/env node
// Atualiza lib/printing/firmware.ts com a versão do programa da estação que o servidor oferece.
// Uso: node scripts/firmware-manifest.mjs <versão> public/firmware/estacao-<versão>.bin
// Chamado pelo firmware/estacao/build.sh depois de compilar. Node 18+, sem dependências.
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const PUBLIC_FIRMWARE = resolve(ROOT, "public/firmware")
const TARGET = resolve(ROOT, "lib/printing/firmware.ts")
const MAX_VERSION_LEN = 40 // FIRMWARE_MAX_LEN em lib/printing/constants.ts
const MAX_APP_BYTES = 3 * 1024 * 1024 // metade da memória reservada ao programa
const ESP_IMAGE_MAGIC = 0xe9

function fail(message) {
  console.error(`erro: ${message}`)
  process.exit(1)
}

const [version, binPath] = process.argv.slice(2)
if (!version || !binPath) fail("uso: node scripts/firmware-manifest.mjs <versão> <arquivo .bin>")
if (version.length > MAX_VERSION_LEN || !/^\d+\.\d+\.\d+$/.test(version)) fail(`versão inválida: ${version}`)

const file = resolve(binPath)
// O servidor monta o endereço como /firmware/<arquivo>: o .bin tem que estar em public/firmware.
if (relative(PUBLIC_FIRMWARE, dirname(file)) !== "") fail(`o arquivo precisa estar em public/firmware: ${binPath}`)
// O nome leva a versão: um arquivo de outra versão nunca é anunciado com este número.
if (basename(file) !== `estacao-${version}.bin`) fail(`o arquivo da versão ${version} se chama estacao-${version}.bin: ${binPath}`)

const bytes = readFileSync(file)
if (bytes.length === 0 || bytes.length > MAX_APP_BYTES) fail(`tamanho inesperado: ${bytes.length} bytes`)
if (bytes[0] !== ESP_IMAGE_MAGIC) fail("não parece um programa de ESP32 (primeiro byte diferente de 0xE9)")

const manifest = {
  version,
  file: basename(file),
  sha256: createHash("sha256").update(bytes).digest("hex"),
  size: bytes.length,
}

const source = `// Versão do programa da placa que o servidor oferece à estação (o arquivo fica em /firmware/<file>).
// O script de build do firmware reescreve este arquivo; null enquanto não há versão publicada.
export const LATEST_FIRMWARE: { version: string; file: string; sha256: string; size: number } | null = {
  version: ${JSON.stringify(manifest.version)},
  file: ${JSON.stringify(manifest.file)},
  sha256: ${JSON.stringify(manifest.sha256)},
  size: ${manifest.size},
}
`

writeFileSync(TARGET, source)
console.log(`lib/printing/firmware.ts: ${manifest.file}, ${manifest.size} bytes, sha256 ${manifest.sha256}`)
