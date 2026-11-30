import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto"
import type { PrintJobKind, PrintStation, Prisma } from "@prisma/client"
import prisma, { TX_OPTIONS } from "@/lib/prisma"
import { hashDeviceCode } from "@/lib/auth/session"
import { businessDay } from "@/lib/domain/businessDay"
import { getStoreOpen } from "@/lib/orders/service"
import { ValidationError } from "@/lib/orders/types"
import { claimJob } from "./claim"
import {
  CHUNK_DELAY_MS,
  CHUNK_SIZE,
  CONFIRM_TIMEOUT_MS,
  FIRMWARE_MAX_LEN,
  HEARTBEAT_WRITE_MS,
  MAX_ATTEMPTS,
  PAIR_CODE_TTL_MS,
  PAIR_MAX_FAILURES,
  PRINTER_NAME,
  RETRY_DELAYS_MS,
  STATION_POLL_CLOSED_MS,
  STATION_POLL_OPEN_MS,
} from "./constants"
import { PairingError, StationAuthError } from "./errors"
import { LATEST_FIRMWARE } from "./firmware"
import { closeJob, followUpAfterPrint, openJob } from "./jobs"

// A estação de impressão (placa ESP32) fala com o servidor só por aqui: pareia com o código do
// painel e depois faz uma consulta só para dar sinal de vida, entregar resultados e pegar trabalho.

export { PairingError, StationAuthError }

/** O servidor guarda só o SHA-256 do token da estação. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

const secret = () => process.env.SESSION_SECRET ?? ""

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const NO_CODE = { stationCodeHash: null, stationCodeExpiresAt: null, stationCodeFailures: 0 }

/** Código de 6 números para parear a estação. Vale um por vez: o novo substitui o anterior. */
export async function createPairingCode(now: Date): Promise<{ code: string; expiresAt: string }> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0")
  const expiresAt = new Date(now.getTime() + PAIR_CODE_TTL_MS)
  const data = { stationCodeHash: await hashDeviceCode(code, secret()), stationCodeExpiresAt: expiresAt, stationCodeFailures: 0 }
  await prisma.storeSetting.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } })
  return { code, expiresAt: expiresAt.toISOString() }
}

/**
 * Troca o código por um token novo. Só existe uma estação: parear de novo derruba a anterior.
 * Código errado conta um erro; no 5º o código deixa de valer.
 */
export async function pairStation(
  code: string,
  info: { firmware?: string },
  now: Date
): Promise<{ stationId: string; token: string }> {
  // Sem código valendo, recusa já, com uma leitura simples: uma placa insistindo com um código
  // velho não trava a linha da configuração da loja.
  const pending = await prisma.storeSetting.findUnique({
    where: { id: 1 },
    select: { stationCodeHash: true, stationCodeExpiresAt: true },
  })
  if (!pending?.stationCodeHash || !pending.stationCodeExpiresAt || pending.stationCodeExpiresAt <= now) {
    throw new PairingError()
  }
  const codeHash = await hashDeviceCode(code.replace(/[\s-]/g, ""), secret())
  const token = randomBytes(32).toString("base64url")
  // A transação devolve null em vez de lançar o erro, para não desfazer a contagem de erros.
  const station = await prisma.$transaction(async (tx) => {
    // Duas tentativas ao mesmo tempo esperam uma pela outra: cada erro conta e só uma pareia.
    await tx.$queryRaw`SELECT id FROM "StoreSetting" WHERE id = 1 FOR UPDATE`
    const setting = await tx.storeSetting.findUnique({ where: { id: 1 } })
    if (!setting?.stationCodeHash || !setting.stationCodeExpiresAt || setting.stationCodeExpiresAt <= now) return null
    if (!sameHash(setting.stationCodeHash, codeHash)) {
      const failures = setting.stationCodeFailures + 1
      await tx.storeSetting.update({
        where: { id: 1 },
        data: failures >= PAIR_MAX_FAILURES ? NO_CODE : { stationCodeFailures: failures },
      })
      return null
    }
    await tx.printStation.deleteMany()
    await tx.storeSetting.update({ where: { id: 1 }, data: NO_CODE })
    const firmware = info.firmware?.slice(0, FIRMWARE_MAX_LEN) ?? null
    return tx.printStation.create({ data: { tokenHash: hashToken(token), firmware, createdAt: now } })
  }, TX_OPTIONS)
  if (!station) throw new PairingError()
  return { stationId: station.id, token }
}

export async function authenticateStation(authorization: string | null): Promise<PrintStation> {
  const match = /^Bearer\s+(\S+)\s*$/.exec(authorization ?? "")
  if (!match) throw new StationAuthError()
  const station = await prisma.printStation.findUnique({ where: { tokenHash: hashToken(match[1]) } })
  if (!station) throw new StationAuthError()
  return station
}

const OUTCOMES = ["printed", "not_sent", "uncertain", "paper_out_after", "error"] as const
const PRINTER_STATES = ["ok", "paper_out", "cover_open", "off"] as const
type Outcome = (typeof OUTCOMES)[number]
type PrinterState = (typeof PRINTER_STATES)[number]
type PollResult = { jobId: number; outcome: Outcome; detail?: string }

export type PollRequest = {
  firmware?: string
  wifiRssi?: number
  uptimeS?: number
  printer: { connected: boolean; state?: PrinterState; error?: string }
  results?: PollResult[]
  wantJob: boolean
}

export type PollResponse = {
  pollMs: number
  job: { id: number; bytes: string } | null
  config: { printerName: string; chunkSize: number; chunkDelayMs: number; confirmTimeoutMs: number }
  firmware: { version: string; url: string; sha256: string; size: number } | null
}

const MAX_RESULTS = 10
const MAX_INT = 2_147_483_647
const MAX_TEXT = 200

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const absent = (v: unknown) => v === undefined || v === null

function optionalText(v: unknown, message: string, max = MAX_TEXT): string | undefined {
  if (absent(v)) return undefined
  if (typeof v !== "string") throw new ValidationError(message)
  return v.slice(0, max)
}

function optionalInt(v: unknown, min: number, message: string): number | undefined {
  if (absent(v)) return undefined
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > MAX_INT) throw new ValidationError(message)
  return v
}

function parseResult(raw: unknown): PollResult {
  if (!isRecord(raw)) throw new ValidationError("Resultado inválido")
  const { jobId, outcome } = raw
  if (typeof jobId !== "number" || !Number.isInteger(jobId) || jobId < 1 || jobId > MAX_INT) {
    throw new ValidationError("Resultado com trabalho inválido")
  }
  if (!OUTCOMES.includes(outcome as Outcome)) throw new ValidationError("Resultado desconhecido")
  return { jobId, outcome: outcome as Outcome, detail: optionalText(raw.detail, "Resultado inválido") }
}

export function parsePollRequest(body: unknown): PollRequest {
  if (!isRecord(body)) throw new ValidationError("Consulta inválida")
  if (typeof body.wantJob !== "boolean") throw new ValidationError("Informe se quer trabalho")
  const printer = body.printer
  if (!isRecord(printer) || typeof printer.connected !== "boolean") {
    throw new ValidationError("Estado da impressora inválido")
  }
  if (!absent(printer.state) && !PRINTER_STATES.includes(printer.state as PrinterState)) {
    throw new ValidationError("Estado da impressora inválido")
  }
  const results = body.results ?? []
  if (!Array.isArray(results)) throw new ValidationError("Resultados devem ser uma lista")
  if (results.length > MAX_RESULTS) throw new ValidationError(`No máximo ${MAX_RESULTS} resultados por consulta`)
  return {
    firmware: optionalText(body.firmware, "Versão inválida", FIRMWARE_MAX_LEN),
    wifiRssi: optionalInt(body.wifiRssi, -MAX_INT, "Sinal do Wi-Fi inválido"),
    uptimeS: optionalInt(body.uptimeS, 0, "Tempo ligado inválido"),
    printer: {
      connected: printer.connected,
      state: absent(printer.state) ? undefined : (printer.state as PrinterState),
      error: optionalText(printer.error, "Erro da impressora inválido"),
    },
    results: results.map(parseResult),
    wantJob: body.wantJob,
  }
}

// Cupons com a versão do pedido (o Cancelado e o teste não contam).
const PAPER_KINDS: PrintJobKind[] = ["NEW", "CHANGED", "COPY"]

/**
 * Grava um resultado da estação. Cada escrita só vale se o trabalho ainda está na etapa lida:
 * o mesmo resultado mandado de novo (resposta perdida, a placa repete) não faz nada.
 */
async function applyResult({ jobId, outcome, detail }: PollResult, now: Date): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const peek = await tx.printJob.findUnique({ where: { id: jobId }, select: { orderId: true } })
    if (!peek) return
    // Trava o pedido antes do trabalho, na mesma ordem do serviço de pedidos, para não travar em ciclo.
    if (peek.orderId !== null) await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${peek.orderId} FOR UPDATE`
    await tx.$queryRaw`SELECT id FROM "PrintJob" WHERE id = ${jobId} FOR UPDATE`
    const job = await tx.printJob.findUnique({ where: { id: jobId } })
    if (!job) return
    const fromPrinting = (data: Prisma.PrintJobUpdateManyMutationInput) =>
      tx.printJob.updateMany({ where: { id: job.id, status: "PRINTING" }, data })

    if (outcome === "printed") {
      // Também vale atrasado, depois de o prazo vencer (conferir) ou de o trabalho ser descartado.
      if (job.status !== "PRINTING" && job.status !== "CHECK" && job.status !== "DISCARDED") return
      if (!(await closeJob(tx, job.id, "PRINTED", now, undefined, job.status))) return
      if (job.orderId === null) return
      await followUpAfterPrint(tx, job, now)
      // Se ainda falta sair um cupom do pedido (Novo, Alterado ou 2ª via, inclusive o ALTERADO que
      // acabou de ser criado), a versão atual não está no papel: o pedido não fica como impresso.
      const pending = await openJob(tx, job.orderId)
      if (!pending || !PAPER_KINDS.includes(pending.kind)) {
        await tx.order.update({ where: { id: job.orderId }, data: { printedAt: now } })
      }
      return
    }
    if (job.status !== "PRINTING") return
    if (outcome === "not_sent") {
      await fromPrinting({
        status: "PENDING", stationId: null, claimedAt: null, leaseUntil: null, reason: detail ?? null, notBefore: now,
      })
    } else if (outcome === "uncertain" || outcome === "paper_out_after") {
      const reason = outcome === "uncertain" ? "sem confirmação da impressora" : "papel acabou durante o cupom"
      await fromPrinting({ status: "CHECK", reason })
    } else {
      const attempts = job.attempts + 1
      const reason = detail ?? "erro na impressora"
      if (attempts >= MAX_ATTEMPTS) {
        await fromPrinting({ status: "FAILED", attempts, reason })
      } else {
        await fromPrinting({
          status: "PENDING", attempts, reason, stationId: null, claimedAt: null, leaseUntil: null,
          notBefore: new Date(now.getTime() + RETRY_DELAYS_MS[attempts - 1]),
        })
      }
    }
  }, TX_OPTIONS)
}

/**
 * Prazo vencido vira conferir: não dá para saber se o papel saiu. Roda na consulta da estação e
 * na do painel, para uma estação que parou de responder não deixar o cartão em "Imprimindo…".
 */
export async function expireLeases(now: Date): Promise<void> {
  await prisma.printJob.updateMany({
    where: { status: "PRINTING", leaseUntil: { lt: now } },
    data: { status: "CHECK", reason: "a estação não respondeu" },
  })
}

// Além do prazo, esperando de outro dia sai da fila. Cada escrita só pega o que ainda está na
// etapa certa, então não precisam de transação.
async function housekeeping(now: Date): Promise<void> {
  await Promise.all([
    expireLeases(now),
    prisma.printJob.updateMany({
      where: { status: "PENDING", businessDay: { not: businessDay(now) } },
      data: { status: "DISCARDED", reason: "dia anterior", openOrderId: null, doneAt: now },
    }),
  ])
}

// Grava o sinal de vida só quando o estado muda ou a cada HEARTBEAT_WRITE_MS. Sinal do Wi-Fi e
// tempo ligado mudam a cada consulta, então vão junto, mas sozinhos não pedem gravação.
async function heartbeat(station: PrintStation, req: PollRequest, now: Date): Promise<void> {
  const reported = {
    firmware: req.firmware ?? station.firmware,
    printerConnected: req.printer.connected,
    printerState: req.printer.state ?? null,
    lastError: req.printer.error ?? null,
  }
  const changed = (Object.keys(reported) as (keyof typeof reported)[]).some((k) => reported[k] !== station[k])
  const due = station.lastSeenAt === null || now.getTime() - station.lastSeenAt.getTime() >= HEARTBEAT_WRITE_MS
  if (!changed && !due) return
  await prisma.printStation.updateMany({
    where: { id: station.id },
    data: { ...reported, lastSeenAt: now, wifiRssi: req.wifiRssi ?? station.wifiRssi, uptimeS: req.uptimeS ?? station.uptimeS },
  })
}

export async function pollStation(station: PrintStation, req: PollRequest, origin: string, now: Date): Promise<PollResponse> {
  // Um resultado por transação: cada um trava só o próprio pedido.
  for (const result of req.results ?? []) await applyResult(result, now)
  await housekeeping(now)
  await heartbeat(station, req, now)
  const job = req.wantJob ? await prisma.$transaction((tx) => claimJob(tx, station.id, now), TX_OPTIONS) : null

  const [storeOpen, active] = await Promise.all([
    getStoreOpen(),
    prisma.printJob.count({ where: { status: { in: ["PENDING", "PRINTING"] } } }),
  ])
  const idle = !storeOpen && active === 0
  const firmware = req.firmware ?? station.firmware
  const offer = LATEST_FIRMWARE && idle && firmware !== LATEST_FIRMWARE.version ? LATEST_FIRMWARE : null

  return {
    pollMs: idle ? STATION_POLL_CLOSED_MS : STATION_POLL_OPEN_MS,
    job,
    config: { printerName: PRINTER_NAME, chunkSize: CHUNK_SIZE, chunkDelayMs: CHUNK_DELAY_MS, confirmTimeoutMs: CONFIRM_TIMEOUT_MS },
    firmware: offer
      ? { version: offer.version, url: `${origin}/firmware/${offer.file}`, sha256: offer.sha256, size: offer.size }
      : null,
  }
}
