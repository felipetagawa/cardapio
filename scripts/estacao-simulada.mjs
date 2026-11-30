#!/usr/bin/env node
// Estação de impressão simulada: faz o papel da placa ESP32 para testar o fluxo inteiro
// contra o servidor local. Node 18+, sem dependências.
import { spawn } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const TOKEN_FILE = join(ROOT, ".estacao-simulada.json")
const APP = join(ROOT, "tools/mac-ble/build/BTTeste.app")
const OUTCOMES = ["printed", "uncertain", "not_sent", "error"]

const USAGE = `Estação de impressão simulada

Uso: node scripts/estacao-simulada.mjs [opções]

  --server URL      servidor (padrão http://localhost:3001)
  --code 123456     código de pareamento do painel (pareia antes de consultar)
  --ble             imprime de verdade na impressora pelo Bluetooth do Mac
  --outcome X       printed | uncertain | not_sent | error (padrão printed; ignorado com --ble)
  --once            sai depois do primeiro trabalho
  --name MPT-II     nome da impressora BLE (padrão: o que o servidor mandar)
  --help            mostra isto

O token fica em .estacao-simulada.json (fora do git).`

const args = process.argv.slice(2)
const opt = { server: "http://localhost:3001", outcome: "printed" }
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  const next = () => {
    if (i + 1 >= args.length) fail(`Falta o valor de ${a}`)
    return args[++i]
  }
  if (a === "--help" || a === "-h") { console.log(USAGE); process.exit(0) }
  else if (a === "--server") opt.server = next()
  else if (a === "--code") opt.code = next()
  else if (a === "--ble") opt.ble = true
  else if (a === "--outcome") opt.outcome = next()
  else if (a === "--once") opt.once = true
  else if (a === "--name") opt.name = next()
  else fail(`Opção desconhecida: ${a}\n\n${USAGE}`)
}
if (!OUTCOMES.includes(opt.outcome)) fail(`--outcome deve ser um de: ${OUTCOMES.join(", ")}`)
opt.server = opt.server.replace(/\/+$/, "")

function fail(msg) {
  console.error(msg)
  process.exit(1)
}
const log = (msg) => console.log(`[${new Date().toLocaleTimeString("pt-BR")}] ${msg}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let stopping = false
process.on("SIGINT", () => {
  if (stopping) process.exit(130)
  stopping = true
  console.log("\nEncerrando (Ctrl+C)...")
})

async function post(path, body, token) {
  const res = await fetch(opt.server + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* resposta sem JSON */ }
  return { status: res.status, json, text }
}

async function pair(code) {
  const r = await post("/api/station/pair", { code, firmware: "sim-1.0.0" })
  if (r.status !== 200 || !r.json?.token) fail(`Não consegui parear (${r.status}): ${r.json?.error ?? r.text}`)
  writeFileSync(TOKEN_FILE, JSON.stringify({ server: opt.server, token: r.json.token }, null, 2))
  log("Pareada. Token guardado em .estacao-simulada.json")
  return r.json.token
}

function loadToken() {
  if (!existsSync(TOKEN_FILE)) return null
  try { return JSON.parse(readFileSync(TOKEN_FILE, "utf8")).token ?? null } catch { return null }
}

// Escreve os bytes num arquivo e roda o app BLE via `open` (o macOS pede Bluetooth para o app).
async function printBle(job, config) {
  if (!existsSync(APP)) fail("Falta compilar o app BLE: rode tools/mac-ble/build.sh")
  const dir = mkdtempSync(join(tmpdir(), "estacao-"))
  const file = join(dir, "job.bin"), out = join(dir, "out.txt"), err = join(dir, "err.txt")
  try {
    writeFileSync(file, Buffer.from(job.bytes, "base64"))
    writeFileSync(out, ""); writeFileSync(err, "")
    const name = opt.name ?? config.printerName
    const cargs = [
      "-W", "-n",
      "--env", "SECS=20", "--env", "NOTIFY=1",
      "--env", `WAIT_S=${Math.ceil(config.confirmTimeoutMs / 1000)}`,
      "--env", `BYTES_FILE=${file}`,
      "--env", `CHUNK=${config.chunkSize}`,
      "--env", `DELAY_MS=${config.chunkDelayMs}`,
      "--stdout", out, "--stderr", err,
      APP, "--args", "print", name,
    ]
    log(`Imprimindo por BLE em ${name}...`)
    await new Promise((res, rej) => {
      const p = spawn("open", cargs, { stdio: "ignore" })
      p.on("error", rej)
      p.on("exit", res)
    })
    const text = readFileSync(out, "utf8")
    const errText = readFileSync(err, "utf8").trim()
    if (errText) log(`stderr do app BLE: ${errText}`)
    if (text.includes("Não encontrei")) return { outcome: "not_sent", detail: "printer_off" }
    const lines = text.split("\n")
    const sent = lines.findIndex((l) => l.includes("último pedaço enviado"))
    const answered = sent >= 0 && lines.slice(sent + 1).some((l) => l.includes("RESPOSTA"))
    return { outcome: answered ? "printed" : "uncertain" }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function handleJob(job, config) {
  log(`Trabalho #${job.id} recebido (${Buffer.from(job.bytes, "base64").length} bytes)`)
  if (opt.ble) return printBle(job, config)
  if (opt.outcome === "error") return { outcome: "error", detail: "erro simulado" }
  return { outcome: opt.outcome }
}

async function main() {
  let token = opt.code ? await pair(opt.code) : loadToken()
  if (!token) fail("Sem token. Gere um código no painel (Impressora) e rode com --code 123456")
  log(`Estação simulada contra ${opt.server}${opt.ble ? " (BLE)" : ` (resultado: ${opt.outcome})`}`)

  let pending = []
  while (!stopping) {
    let r
    try {
      r = await post("/api/station/poll", {
        firmware: "sim-1.0.0",
        printer: { connected: true, state: "ok" },
        results: pending,
        wantJob: pending.length === 0,
      }, token)
    } catch (e) {
      log(`Sem conexão com o servidor (${e.cause?.code ?? e.message}). Tentando de novo em 3s`)
      await sleep(3000)
      continue
    }
    if (r.status === 401) fail("Token recusado (401): pareie de novo com --code")
    if (r.status !== 200 || !r.json) {
      log(`Consulta falhou (${r.status}): ${r.json?.error ?? r.text}`)
      await sleep(3000)
      continue
    }
    if (pending.length) {
      log(`Resultado entregue: ${pending.map((p) => `#${p.jobId} ${p.outcome}`).join(", ")}`)
      if (opt.once) break
    }
    pending = []
    const { job, config, pollMs } = r.json
    if (job) {
      const result = await handleJob(job, config)
      pending = [{ jobId: job.id, ...result }]
      log(`Trabalho #${job.id}: ${result.outcome}${result.detail ? ` (${result.detail})` : ""}`)
      continue // entrega o resultado na hora
    }
    await sleep(Math.max(500, pollMs ?? 3000))
  }
  log("Estação encerrada.")
}

main().catch((e) => fail(`Erro: ${e.message}`))
