import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { NextRequest } from "next/server"
import prisma from "@/lib/prisma"
import { POST as pair } from "@/app/api/station/pair/route"
import { POST as poll } from "@/app/api/station/poll/route"
import { businessDay } from "@/lib/domain/businessDay"
import { applyOrderAction, createOrder, getOrder, setStoreOpen, updateOrder } from "@/lib/orders/service"
import { orderInclude } from "@/lib/orders/queue"
import { snapshotOfRow } from "@/lib/orders/snapshot"
import { getPrinterStatus } from "@/lib/printing/admin"
import { closeJob, createJob } from "@/lib/printing/jobs"
import * as receipt from "@/lib/printing/receipt"
import { createPairingCode, hashToken } from "@/lib/printing/station"
import { resetOrders, resetPrinting } from "./db"

// Versão de firmware oferecida: null, salvo no teste que liga uma.
const firmware = vi.hoisted(() => ({
  latest: null as { version: string; file: string; sha256: string; size: number } | null,
}))
vi.mock("@/lib/printing/firmware", () => ({
  get LATEST_FIRMWARE() {
    return firmware.latest
  },
}))

// As rotas usam `new Date()`; o relógio fica parado aqui e anda com vi.setSystemTime.
// Quinta 20:00: dentro da janela de atendimento (lib/domain/storeHours).
const now = new Date("2026-10-29T20:00:00-03:00")
const at = (s: number) => new Date(now.getTime() + s * 1000)
const ORIGIN = "https://loja.test"

const request = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`${ORIGIN}${path}`, { method: "POST", body: JSON.stringify(body), headers })
const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

async function pairWith(code: string, version = "1.0.0") {
  const res = await pair(request("/api/station/pair", { code, firmware: version }))
  return { status: res.status, body: await res.json() }
}

async function newStation(version = "1.0.0"): Promise<string> {
  const { code } = await createPairingCode(new Date())
  const { status, body } = await pairWith(code, version)
  expect(status).toBe(200)
  return body.token
}

type Result = { jobId: number; outcome: string; detail?: string }
type PollBody = {
  wantJob?: boolean
  results?: Result[]
  printer?: object
  firmware?: string
  wifiRssi?: number
  uptimeS?: number
}

async function pollAs(token: string, body: PollBody = {}) {
  const res = await poll(
    request(
      "/api/station/poll",
      { firmware: "1.0.0", printer: { connected: true, state: "ok" }, wantJob: true, ...body },
      bearer(token)
    )
  )
  return { status: res.status, body: await res.json(), headers: res.headers }
}

const report = (token: string, jobId: number, outcome: string, detail?: string) =>
  pollAs(token, { wantJob: false, results: [{ jobId, outcome, detail }] })

const pid = async (name: string) => (await prisma.product.findFirstOrThrow({ where: { name } })).id
const input = async (quantity = 1) => ({
  customerName: "Ana", customerPhone: null, pickup: false, address: "Rua A, 10", neighborhood: "Centro",
  lat: -21.05, lng: -49.69, addressInCity: true, note: null, paymentMethod: "PIX" as const, split: null, changeFor: null, paid: false,
  items: [{ productId: await pid("Calabresa"), quantity, extraIds: [] }],
})
const newOrder = async (when = new Date()) => createOrder(await input(), { source: "PANEL", now: when })

const jobOf = (id: number) => prisma.printJob.findUniqueOrThrow({ where: { id } })
const jobsOf = (orderId: number) => prisma.printJob.findMany({ where: { orderId }, orderBy: { id: "asc" } })
const kinds = async (orderId: number) => (await jobsOf(orderId)).map((j) => [j.kind, j.status])
const rowOf = (orderId: number) => prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude })
const printedAtOf = async (orderId: number) => (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).printedAt
const has = (bytes: string, text: string) => Buffer.from(bytes, "base64").includes(Buffer.from(text, "latin1"))

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(now)
  firmware.latest = null
  await resetOrders()
  await resetPrinting()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("parear", () => {
  test("parear com código certo devolve token; código usado não serve de novo", async () => {
    const { code, expiresAt } = await createPairingCode(now)
    expect(code).toMatch(/^\d{6}$/)
    expect(expiresAt).toBe(at(600).toISOString())

    const first = await pairWith(code)
    expect(first.status).toBe(200)
    expect(first.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const station = await prisma.printStation.findUniqueOrThrow({ where: { id: first.body.stationId } })
    expect(station).toMatchObject({ tokenHash: hashToken(first.body.token), firmware: "1.0.0" })
    expect(hashToken(first.body.token)).toMatch(/^[0-9a-f]{64}$/)
    expect((await pollAs(first.body.token, { wantJob: false })).status).toBe(200)

    expect(await pairWith(code)).toEqual({ status: 403, body: { error: "Código inválido ou vencido" } })
    expect(await prisma.printStation.count()).toBe(1)
  })

  test("cinco códigos errados invalidam o código", async () => {
    const { code } = await createPairingCode(now)
    const wrong = code === "000000" ? "111111" : "000000"
    for (let i = 0; i < 5; i++) expect((await pairWith(wrong)).status).toBe(403)
    expect(await pairWith(code)).toEqual({ status: 403, body: { error: "Código inválido ou vencido" } })
    expect(await prisma.printStation.count()).toBe(0)
  })

  test("quatro códigos errados ainda deixam o certo parear", async () => {
    const { code } = await createPairingCode(now)
    const wrong = code === "000000" ? "111111" : "000000"
    for (let i = 0; i < 4; i++) expect((await pairWith(wrong)).status).toBe(403)
    expect((await pairWith(code)).status).toBe(200)
  })

  test("versão da placa comprida é cortada", async () => {
    const { code } = await createPairingCode(now)
    const { body } = await pairWith(code, "v".repeat(60))
    expect((await prisma.printStation.findUniqueOrThrow({ where: { id: body.stationId } })).firmware).toBe("v".repeat(40))
    await pollAs(body.token, { firmware: "w".repeat(60) })
    expect((await prisma.printStation.findFirstOrThrow()).firmware).toBe("w".repeat(40))
  })

  test("código vencido", async () => {
    const { code } = await createPairingCode(now)
    vi.setSystemTime(at(11 * 60))
    expect(await pairWith(code)).toEqual({ status: 403, body: { error: "Código inválido ou vencido" } })
    expect(await prisma.printStation.count()).toBe(0)
  })

  test("sem código valendo, recusa antes de travar a configuração da loja", async () => {
    const transaction = vi.spyOn(prisma, "$transaction")
    expect(await pairWith("123456")).toEqual({ status: 403, body: { error: "Código inválido ou vencido" } })
    const { code } = await createPairingCode(now)
    vi.setSystemTime(at(11 * 60))
    expect(await pairWith(code)).toEqual({ status: 403, body: { error: "Código inválido ou vencido" } })
    expect(transaction).not.toHaveBeenCalled()
    expect(await prisma.printStation.count()).toBe(0)
  })

  test("parear de novo derruba a estação antiga", async () => {
    const old = await newStation()
    const fresh = await newStation()
    expect(await pollAs(old)).toMatchObject({ status: 401, body: { error: "Estação não autorizada" } })
    expect((await pollAs(fresh)).status).toBe(200)
    expect(await prisma.printStation.count()).toBe(1)
  })
})

describe("consulta", () => {
  test("poll sem token ou com token errado devolve 401", async () => {
    const token = await newStation()
    const body = { printer: { connected: true }, wantJob: true }
    const noToken = await poll(request("/api/station/poll", body))
    expect([noToken.status, await noToken.json()]).toEqual([401, { error: "Estação não autorizada" }])
    expect(noToken.headers.get("cache-control")).toBe("no-store")
    expect((await pollAs("x".repeat(43))).status).toBe(401)
    expect((await poll(request("/api/station/poll", body, { authorization: `Basic ${token}` }))).status).toBe(401)
    expect((await poll(request("/api/station/poll", body, { authorization: token }))).status).toBe(401)
  })

  test.each([
    ["corpo que não é objeto", []],
    ["sem wantJob", { printer: { connected: true } }],
    ["wantJob que não é sim ou não", { wantJob: "sim", printer: { connected: true } }],
    ["sem impressora", { wantJob: true }],
    ["impressora conectada que não é sim ou não", { wantJob: true, printer: { connected: 1 } }],
    ["estado da impressora desconhecido", { wantJob: true, printer: { connected: true, state: "quebrada" } }],
    ["resultados que não são lista", { wantJob: false, printer: { connected: true }, results: {} }],
    ["onze resultados", { wantJob: false, printer: { connected: true }, results: Array.from({ length: 11 }, (_, i) => ({ jobId: i + 1, outcome: "printed" })) }],
    ["resultado desconhecido", { wantJob: false, printer: { connected: true }, results: [{ jobId: 1, outcome: "talvez" }] }],
    ["jobId quebrado", { wantJob: false, printer: { connected: true }, results: [{ jobId: 1.5, outcome: "printed" }] }],
    ["jobId em texto", { wantJob: false, printer: { connected: true }, results: [{ jobId: "1", outcome: "printed" }] }],
    ["sinal do Wi-Fi em texto", { wantJob: false, printer: { connected: true }, wifiRssi: "-60" }],
  ])("consulta com %s devolve 400", async (_, body) => {
    const token = await newStation()
    const res = await poll(request("/api/station/poll", body, bearer(token)))
    expect(res.status).toBe(400)
    expect(typeof (await res.json()).error).toBe("string")
  })

  test("sinal de vida só é gravado a cada 15 s ou quando a impressora muda", async () => {
    const token = await newStation()
    const station = () => prisma.printStation.findFirstOrThrow()
    await pollAs(token, { wifiRssi: -60, uptimeS: 100 })
    expect(await station()).toMatchObject({
      lastSeenAt: now, firmware: "1.0.0", wifiRssi: -60, uptimeS: 100, printerConnected: true, printerState: "ok", lastError: null,
    })

    vi.setSystemTime(at(5))
    await pollAs(token, { wifiRssi: -62, uptimeS: 105 })
    expect(await station()).toMatchObject({ lastSeenAt: now, uptimeS: 100 })

    vi.setSystemTime(at(6))
    await pollAs(token, { printer: { connected: true, state: "paper_out", error: "sem papel" } })
    expect(await station()).toMatchObject({ lastSeenAt: at(6), printerState: "paper_out", lastError: "sem papel" })

    vi.setSystemTime(at(22))
    await pollAs(token, { printer: { connected: true, state: "paper_out", error: "sem papel" } })
    expect((await station()).lastSeenAt).toEqual(at(22))
  })

  test("pollMs é 1500 com a loja aberta e 60000 fechada sem trabalhos", async () => {
    const token = await newStation()
    expect((await pollAs(token)).body.pollMs).toBe(60000)
    await setStoreOpen(true)
    expect((await pollAs(token)).body.pollMs).toBe(1500)
    await setStoreOpen(false)
    await newOrder()
    expect((await pollAs(token, { wantJob: false })).body.pollMs).toBe(1500)
  })

  test("fora da janela de atendimento, fechada sem trabalhos: 30 min, sem passar das 17:00", async () => {
    const token = await newStation()
    vi.setSystemTime(new Date("2026-10-27T20:00:00-03:00")) // terça
    expect((await pollAs(token)).body.pollMs).toBe(30 * 60_000)
    vi.setSystemTime(new Date("2026-10-29T16:50:00-03:00")) // quinta, 10 min antes da janela
    expect((await pollAs(token)).body.pollMs).toBe(10 * 60_000)
    vi.setSystemTime(new Date("2026-10-27T20:00:00-03:00"))
    await setStoreOpen(true)
    expect((await pollAs(token)).body.pollMs).toBe(1500)
  })

  test("oferece firmware só com loja fechada e sem trabalhos", async () => {
    const token = await newStation()
    expect((await pollAs(token)).body.firmware).toBeNull()

    firmware.latest = { version: "9.9.9", file: "estacao-9.9.9.bin", sha256: "ab".repeat(32), size: 1234 }
    expect((await pollAs(token)).body.firmware).toEqual({
      version: "9.9.9", url: "https://loja.test/firmware/estacao-9.9.9.bin", sha256: "ab".repeat(32), size: 1234,
    })
    expect((await pollAs(token, { firmware: "9.9.9" })).body.firmware).toBeNull()

    await setStoreOpen(true)
    expect((await pollAs(token)).body.firmware).toBeNull()
    await setStoreOpen(false)
    await newOrder()
    expect((await pollAs(token, { wantJob: false })).body.firmware).toBeNull()
  })
})

describe("pegar trabalho", () => {
  test("poll pega o trabalho NEW e devolve bytes ESC/POS", async () => {
    const token = await newStation()
    const order = await newOrder()
    const { status, body, headers } = await pollAs(token)
    expect(status).toBe(200)
    expect(headers.get("cache-control")).toBe("no-store")

    const job = await prisma.printJob.findFirstOrThrow({ where: { orderId: order.id } })
    expect(body.job.id).toBe(job.id)
    const bytes = Buffer.from(body.job.bytes, "base64")
    expect([...bytes.subarray(0, 7)]).toEqual([0x1b, 0x40, 0x1c, 0x2e, 0x1b, 0x74, 0x02])
    expect([...bytes.subarray(-3)]).toEqual([0x1d, 0x72, 0x01])
    expect(has(body.job.bytes, `#${order.number}`)).toBe(true)

    const station = await prisma.printStation.findFirstOrThrow()
    expect(job).toMatchObject({
      status: "PRINTING", kind: "NEW", stationId: station.id, claimedAt: now, leaseUntil: at(90),
      snapshot: snapshotOfRow(await rowOf(order.id)),
    })
    expect(body.config).toEqual({ printerName: "MPT-II", chunkSize: 100, chunkDelayMs: 60, confirmTimeoutMs: 30000 })
    expect((await getOrder(order.id)).print).toMatchObject({ status: "PRINTING" })
    expect((await pollAs(token)).body.job).toBeNull()
  })

  test("duas consultas ao mesmo tempo não pegam o mesmo trabalho", async () => {
    const token = await newStation()
    await newOrder()
    const [a, b] = await Promise.all([pollAs(token), pollAs(token)])
    expect([a.status, b.status]).toEqual([200, 200])
    expect([a.body.job, b.body.job].filter(Boolean)).toHaveLength(1)
    expect(await prisma.printJob.count({ where: { status: "PRINTING" } })).toBe(1)
  })

  test("trabalho TEST tem prioridade", async () => {
    const token = await newStation()
    const order = await newOrder()
    const testJob = await createJob(prisma, { orderId: null, businessDay: businessDay(now), kind: "TEST", manual: true, now })

    const first = (await pollAs(token)).body.job
    expect(first.id).toBe(testJob.id)
    expect(has(first.bytes, "Teste de impress")).toBe(true)
    expect(await jobOf(testJob.id)).toMatchObject({ status: "PRINTING", snapshot: null })

    await report(token, testJob.id, "printed")
    expect(await jobOf(testJob.id)).toMatchObject({ status: "PRINTED", doneAt: now })
    const next = (await pollAs(token)).body.job
    expect(next.id).toBe((await jobsOf(order.id))[0].id)
  })

  test("pendente de ontem é descartado", async () => {
    const token = await newStation()
    const old = await newOrder(new Date(now.getTime() - 24 * 3600_000))
    expect(await kinds(old.id)).toEqual([["NEW", "PENDING"]])
    expect((await pollAs(token)).body.job).toBeNull()
    expect(await jobsOf(old.id)).toMatchObject([{ status: "DISCARDED", reason: "dia anterior", openOrderId: null, doneAt: now }])
  })

  test("consulta sem resultado e sem pedir trabalho não abre transação", async () => {
    const token = await newStation()
    await newOrder(new Date(now.getTime() - 24 * 3600_000))
    const transaction = vi.spyOn(prisma, "$transaction")
    expect((await pollAs(token, { wantJob: false })).status).toBe(200)
    expect(transaction).not.toHaveBeenCalled()
    expect(await prisma.printJob.findFirstOrThrow()).toMatchObject({ status: "DISCARDED", reason: "dia anterior" })
  })

  test("trabalho sem pedido que não é teste é descartado ao pegar", async () => {
    const token = await newStation()
    const orphan = await createJob(prisma, { orderId: null, businessDay: businessDay(now), kind: "NEW", manual: false, now })
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    expect((await pollAs(token)).body.job).toBeNull()
    expect(await jobOf(orphan.id)).toMatchObject({ status: "DISCARDED", reason: "pedido não encontrado", doneAt: now })
    expect(logged).not.toHaveBeenCalled()
  })

  test("cupom que não dá para montar vira FAILED", async () => {
    const token = await newStation()
    const order = await newOrder()
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    const broken = vi.spyOn(receipt, "buildReceipt").mockImplementation(() => {
      throw new Error("quebrou")
    })
    expect((await pollAs(token)).body.job).toBeNull()
    const [job] = await jobsOf(order.id)
    expect(job).toMatchObject({ status: "FAILED", reason: "não deu para montar o cupom", openOrderId: order.id })
    expect(logged).toHaveBeenCalledTimes(1)
    expect((await getOrder(order.id)).print).toMatchObject({ status: "FAILED" })

    broken.mockRestore()
    await applyOrderAction(order.id, "reprint")
    expect((await pollAs(token)).body.job.id).toBe(job.id)
  })

  test("pegar um CANCELADO monta o papel de cancelado", async () => {
    const token = await newStation()
    const order = await newOrder()
    await report(token, (await pollAs(token)).body.job.id, "printed")
    await applyOrderAction(order.id, "cancel")
    expect(await kinds(order.id)).toEqual([["NEW", "PRINTED"], ["CANCELED", "PENDING"]])

    const slip = (await pollAs(token)).body.job
    expect(has(slip.bytes, "CANCELADO")).toBe(true)
    expect(has(slip.bytes, `#${order.number}`)).toBe(true)
    expect(has(slip.bytes, "Tire o cupom")).toBe(true)
    expect(has(slip.bytes, "TOTAL")).toBe(false)
    expect(await jobOf(slip.id)).toMatchObject({ kind: "CANCELED", status: "PRINTING" })
  })

  test("ALTERADO sem papel guardado usa o resumo da última mudança", async () => {
    const token = await newStation()
    const order = await newOrder()
    // Papel impresso sem o registro do que foi para ele.
    await closeJob(prisma, (await jobsOf(order.id))[0].id, "PRINTED", now)
    await updateOrder(order.id, await input(2), { now })
    expect(await kinds(order.id)).toEqual([["NEW", "PRINTED"], ["CHANGED", "PENDING"]])
    await prisma.orderChange.updateMany({ where: { orderId: order.id }, data: { summary: "Trocou o recheio" } })

    const changed = (await pollAs(token)).body.job
    expect(has(changed.bytes, "ALTERADO")).toBe(true)
    expect(has(changed.bytes, "Mudou: Trocou o recheio")).toBe(true)
  })
})

describe("resultados", () => {
  test("resultado printed fecha o trabalho e marca o pedido impresso", async () => {
    const token = await newStation()
    const order = await newOrder()
    const { body } = await pollAs(token)
    vi.setSystemTime(at(8))
    const res = await report(token, body.job.id, "printed")
    expect([res.status, res.body.job]).toEqual([200, null])
    expect(await jobOf(body.job.id)).toMatchObject({ status: "PRINTED", openOrderId: null, doneAt: at(8) })
    expect(await getOrder(order.id)).toMatchObject({ printed: true, print: { status: "PRINTED", kind: "NEW" } })
    expect(await printedAtOf(order.id)).toEqual(at(8))
  })

  test("o mesmo resultado duas vezes não cria nada a mais", async () => {
    const token = await newStation()
    const order = await newOrder()
    const { body } = await pollAs(token)
    // O pedido muda enquanto o cupom está saindo.
    await updateOrder(order.id, await input(2), { now })

    const first = await report(token, body.job.id, "printed")
    vi.setSystemTime(at(5))
    const again = await report(token, body.job.id, "printed")
    expect([first.status, again.status]).toEqual([200, 200])
    expect(await kinds(order.id)).toEqual([["NEW", "PRINTED"], ["CHANGED", "PENDING"]])
    // O papel tem a versão antiga: o pedido não fica como impresso.
    expect(await getOrder(order.id)).toMatchObject({ printed: false, print: { status: "PENDING", kind: "CHANGED" } })
    expect(await printedAtOf(order.id)).toBeNull()

    // O ALTERADO sai com o que mudou desde o último papel.
    const changed = (await pollAs(token)).body.job
    expect(has(changed.bytes, "ALTERADO")).toBe(true)
    expect(has(changed.bytes, "Mudou: +1 Calabresa")).toBe(true)
    expect(await jobOf(changed.id)).toMatchObject({ kind: "CHANGED", snapshot: snapshotOfRow(await rowOf(order.id)) })
  })

  test("printed repetido não muda a hora do papel", async () => {
    const token = await newStation()
    const order = await newOrder()
    const { body } = await pollAs(token)
    await report(token, body.job.id, "printed")
    vi.setSystemTime(at(5))
    await pollAs(token, { wantJob: false, results: [{ jobId: body.job.id, outcome: "printed" }, { jobId: body.job.id, outcome: "printed" }] })
    expect(await printedAtOf(order.id)).toEqual(now)
    expect(await jobsOf(order.id)).toMatchObject([{ kind: "NEW", status: "PRINTED", doneAt: now }])
  })

  test("resultado de trabalho que não existe é ignorado", async () => {
    const token = await newStation()
    const order = await newOrder()
    expect((await report(token, 999_999, "printed")).status).toBe(200)
    expect(await kinds(order.id)).toEqual([["NEW", "PENDING"]])
  })

  test("not_sent volta a esperar sem contar tentativa", async () => {
    const token = await newStation()
    const order = await newOrder()
    const { body } = await pollAs(token)
    vi.setSystemTime(at(3))
    await report(token, body.job.id, "not_sent", "paper_out")
    expect(await jobOf(body.job.id)).toMatchObject({
      status: "PENDING", attempts: 0, stationId: null, claimedAt: null, leaseUntil: null,
      reason: "paper_out", notBefore: at(3), openOrderId: order.id,
    })
    expect((await pollAs(token)).body.job.id).toBe(body.job.id)
  })

  test("uncertain vira CHECK; prazo vencido vira CHECK e não volta para a fila", async () => {
    const token = await newStation()
    const a = await newOrder()
    const first = (await pollAs(token)).body.job
    await report(token, first.id, "uncertain")
    expect(await jobOf(first.id)).toMatchObject({ status: "CHECK", reason: "sem confirmação da impressora", openOrderId: a.id })

    const b = await newOrder()
    const second = (await pollAs(token)).body.job
    expect(second.id).not.toBe(first.id)
    vi.setSystemTime(at(90))
    await pollAs(token, { wantJob: false })
    expect((await jobOf(second.id)).status).toBe("PRINTING")

    vi.setSystemTime(at(91))
    expect((await pollAs(token)).body.job).toBeNull()
    expect(await jobOf(second.id)).toMatchObject({ status: "CHECK", reason: "a estação não respondeu", openOrderId: b.id })
    expect((await getOrder(b.id)).print).toMatchObject({ status: "CHECK" })
  })

  test("estação parou de consultar: a consulta do painel já vence o prazo", async () => {
    const token = await newStation()
    const order = await newOrder()
    const { body } = await pollAs(token)
    expect(body.job).not.toBeNull()

    await getPrinterStatus(at(90))
    expect((await jobOf(body.job.id)).status).toBe("PRINTING")

    await getPrinterStatus(at(91))
    expect(await jobOf(body.job.id)).toMatchObject({ status: "CHECK", reason: "a estação não respondeu", openOrderId: order.id })
    expect((await getOrder(order.id)).print).toMatchObject({ status: "CHECK" })
  })

  test("papel acabou no meio vira CHECK", async () => {
    const token = await newStation()
    await newOrder()
    const { body } = await pollAs(token)
    await report(token, body.job.id, "paper_out_after")
    expect(await jobOf(body.job.id)).toMatchObject({ status: "CHECK", reason: "papel acabou durante o cupom" })
  })

  test("not_sent, error e uncertain de um trabalho em conferir são ignorados", async () => {
    const token = await newStation()
    await newOrder()
    const { body } = await pollAs(token)
    await report(token, body.job.id, "uncertain")
    const before = await jobOf(body.job.id)
    expect(before.status).toBe("CHECK")
    vi.setSystemTime(at(5))
    await pollAs(token, {
      wantJob: false,
      results: [
        { jobId: body.job.id, outcome: "not_sent", detail: "printer_off" },
        { jobId: body.job.id, outcome: "error", detail: "falha" },
        { jobId: body.job.id, outcome: "uncertain" },
        { jobId: body.job.id, outcome: "paper_out_after" },
      ],
    })
    expect(await jobOf(body.job.id)).toEqual(before)
  })

  test("printed atrasado de um descartado não marca impresso com outro cupom esperando", async () => {
    const token = await newStation()
    const order = await newOrder()
    const { body } = await pollAs(token)
    vi.setSystemTime(at(91))
    await pollAs(token, { wantJob: false })
    await applyOrderAction(order.id, "ready")
    expect(await jobOf(body.job.id)).toMatchObject({ status: "DISCARDED" })
    await applyOrderAction(order.id, "reprint")

    await report(token, body.job.id, "printed")
    expect(await kinds(order.id)).toEqual([["NEW", "PRINTED"], ["NEW", "PENDING"]])
    expect(await printedAtOf(order.id)).toBeNull()
    expect((await getOrder(order.id)).printed).toBe(false)
  })

  test("printed atrasado de um trabalho em conferir conta como impresso", async () => {
    const token = await newStation()
    const order = await newOrder()
    const { body } = await pollAs(token)
    vi.setSystemTime(at(100))
    await pollAs(token, { wantJob: false })
    expect((await jobOf(body.job.id)).status).toBe("CHECK")
    await report(token, body.job.id, "printed")
    expect(await jobOf(body.job.id)).toMatchObject({ status: "PRINTED", openOrderId: null, doneAt: at(100) })
    expect(await getOrder(order.id)).toMatchObject({ printed: true, print: { status: "PRINTED" } })
  })

  test("três erros viram FAILED; o segundo erro espera 30 s", async () => {
    const token = await newStation()
    const order = await newOrder()
    const id = (await pollAs(token)).body.job.id

    await report(token, id, "error", "falha ao escrever")
    expect(await jobOf(id)).toMatchObject({ status: "PENDING", attempts: 1, notBefore: at(10), stationId: null, leaseUntil: null })
    vi.setSystemTime(at(9))
    expect((await pollAs(token)).body.job).toBeNull()
    vi.setSystemTime(at(10))
    expect((await pollAs(token)).body.job.id).toBe(id)

    await report(token, id, "error")
    expect(await jobOf(id)).toMatchObject({ status: "PENDING", attempts: 2, notBefore: at(40) })
    vi.setSystemTime(at(39))
    expect((await pollAs(token)).body.job).toBeNull()
    vi.setSystemTime(at(40))
    expect((await pollAs(token)).body.job.id).toBe(id)

    await report(token, id, "error")
    expect(await jobOf(id)).toMatchObject({ status: "FAILED", attempts: 3, reason: "erro na impressora", openOrderId: order.id })
    expect((await pollAs(token)).body.job).toBeNull()
    expect((await getOrder(order.id)).print).toMatchObject({ status: "FAILED" })
  })
})
