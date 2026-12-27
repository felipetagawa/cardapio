import { afterEach, beforeEach, expect, test, vi } from "vitest"
import prisma from "@/lib/prisma"
import { GET as printerGet, POST as printerPost } from "@/app/api/admin/printer/route"
import { GET as queue } from "@/app/api/admin/queue/route"
import * as admin from "@/lib/printing/admin"
import { getPrinterStatus, printerAction } from "@/lib/printing/admin"
import { hashToken } from "@/lib/printing/station"
import { createOrder, setStoreOpen } from "@/lib/orders/service"
import { resetOrders, resetPrinting } from "./db"
import { signIn, signOut } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))

// Quinta 20:00: dentro da janela de atendimento (lib/domain/storeHours).
const now = new Date("2026-10-29T20:00:00-03:00")
const ago = (s: number) => new Date(now.getTime() - s * 1000)
const post = (body: unknown) => new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) })
const station = (data: Record<string, unknown> = {}) =>
  prisma.printStation.create({ data: { tokenHash: hashToken(`t${Math.random()}`), printerConnected: true, printerState: "ok", ...data } })

beforeEach(async () => {
  await signIn()
  await resetOrders()
  await resetPrinting()
})
afterEach(() => {
  signOut()
  vi.restoreAllMocks()
})

test("sem estação: configured false e problem null", async () => {
  expect(await getPrinterStatus(now)).toMatchObject({ configured: false, online: false, problem: null, waiting: 0, pairedAt: null })
})
test("estação vista há 10 s com loja aberta está online", async () => {
  await setStoreOpen(true)
  await station({ lastSeenAt: ago(10), firmware: "1.0.0", createdAt: ago(60) })
  expect(await getPrinterStatus(now)).toMatchObject({
    configured: true, online: true, problem: null, firmware: "1.0.0", pairedAt: ago(60).toISOString(),
  })
})
test("estação vista há 2 min com loja aberta: problema sem internet desde", async () => {
  await setStoreOpen(true)
  await station({ lastSeenAt: ago(120) })
  const s = await getPrinterStatus(now)
  expect(s.online).toBe(false)
  expect(s.problem).toBe("A estação está sem internet desde 19:58")
})
test("loja acabou de abrir: estação vista há 50 s (consulta de loja fechada) continua online", async () => {
  await setStoreOpen(true)
  await station({ lastSeenAt: ago(50) })
  expect(await getPrinterStatus(now)).toMatchObject({ online: true, problem: null })
})
test("loja fechada: vista há 4 min continua online; há 6 min, sem internet", async () => {
  const s = await station({ lastSeenAt: ago(240) })
  expect((await getPrinterStatus(now)).online).toBe(true)
  await prisma.printStation.update({ where: { id: s.id }, data: { lastSeenAt: ago(360) } })
  expect((await getPrinterStatus(now)).problem).toBe("A estação está sem internet desde 19:54")
})
test("fora da janela, estação dormindo 30 min não aparece sem internet", async () => {
  const tuesday = new Date("2026-10-27T20:00:00-03:00")
  const before = (min: number) => new Date(tuesday.getTime() - min * 60_000)
  const s = await station({ lastSeenAt: before(29) })
  expect((await getPrinterStatus(tuesday)).online).toBe(true)
  // Loja aberta pelo painel fora do horário: a estação ainda está na espera de 30 min.
  expect((await getPrinterStatus(tuesday, true)).online).toBe(true)
  await prisma.printStation.update({ where: { id: s.id }, data: { lastSeenAt: before(32) } })
  expect((await getPrinterStatus(tuesday, true)).online).toBe(false)
  expect((await getPrinterStatus(tuesday)).online).toBe(true) // fechada: tolera perder uma consulta
  await prisma.printStation.update({ where: { id: s.id }, data: { lastSeenAt: before(61) } })
  expect((await getPrinterStatus(tuesday)).online).toBe(false)
})
test("loja aberta informada por quem chama vale no lugar da leitura do banco", async () => {
  await station({ lastSeenAt: ago(100) })
  expect((await getPrinterStatus(now)).online).toBe(true)
  expect((await getPrinterStatus(now, true)).online).toBe(false)
})
test("impressora sem papel aparece como problema", async () => {
  await setStoreOpen(true)
  await station({ lastSeenAt: ago(5), printerState: "paper_out" })
  expect((await getPrinterStatus(now)).problem).toBe("Impressora sem papel")
})
test("action code devolve 6 dígitos e expira em 10 min", async () => {
  const r = (await printerAction("code", undefined, now)) as { code: string; expiresAt: string; issuedAt: string }
  expect(r.code).toMatch(/^\d{6}$/)
  expect(r.expiresAt).toBe(new Date(now.getTime() + 600_000).toISOString())
  expect(r.issuedAt).toBe(now.toISOString())
})
test("action test cria um TEST esperando; repetir não duplica", async () => {
  await printerAction("test", undefined, now)
  await printerAction("test", undefined, now)
  const jobs = await prisma.printJob.findMany({ where: { kind: "TEST" } })
  expect(jobs).toHaveLength(1)
  expect(jobs[0]).toMatchObject({ status: "PENDING", orderId: null, manual: true })
})
test("action remove derruba o token", async () => {
  await station({ lastSeenAt: ago(1) })
  await printerAction("test", undefined, now)
  expect(await printerAction("remove", undefined, now)).toEqual({ ok: true })
  expect(await prisma.printStation.count()).toBe(0)
  expect(await prisma.printJob.findFirstOrThrow()).toMatchObject({ status: "DISCARDED", reason: "estação removida" })
})
test("autoPrint liga e desliga; valor errado dá 400", async () => {
  expect(await (await printerPost(post({ action: "autoPrint", value: false }))).json()).toEqual({ autoPrint: false })
  expect((await getPrinterStatus(now)).autoPrint).toBe(false)
  expect((await printerPost(post({ action: "autoPrint", value: "x" }))).status).toBe(400)
  expect((await printerPost(post({ action: "nada" }))).status).toBe(400)
})
test("rotas exigem login", async () => {
  signOut()
  expect((await printerGet(new Request("http://localhost/x"))).status).toBe(401)
  expect((await printerPost(post({ action: "test" }))).status).toBe(401)
})
test("fila devolve printer junto", async () => {
  const body = await (await queue(new Request("http://localhost/x"))).json()
  expect(body.printer).toMatchObject({ configured: false })
  expect(Object.keys(body)).toEqual(expect.arrayContaining(["orders", "isOpen", "serverTime", "printer"]))
})
test("fila lê a configuração da loja só duas vezes", async () => {
  // Contador feito à mão: o vi.spyOn, ao restaurar, estraga o método do Prisma para os outros testes.
  const delegate = prisma.storeSetting
  const original = delegate.findUnique as (...args: unknown[]) => unknown
  let reads = 0
  const counting = (...args: unknown[]) => {
    reads += 1
    return original(...args)
  }
  Object.assign(delegate, { findUnique: counting })
  try {
    expect((await queue(new Request("http://localhost/x"))).status).toBe(200)
  } finally {
    Object.assign(delegate, { findUnique: original })
  }
  expect(reads).toBe(2)
})
test("fila: trabalho com prazo vencido já volta como conferir na mesma resposta", async () => {
  await station({ lastSeenAt: new Date() })
  const product = await prisma.product.findFirstOrThrow({ where: { name: "Calabresa" } })
  const order = await createOrder(
    {
      customerName: "Ana", customerPhone: null, pickup: true, address: null, neighborhood: null, lat: null, lng: null,
      addressInCity: true, note: null, paymentMethod: "PIX", split: null, changeFor: null, paid: false,
      items: [{ productId: product.id, quantity: 1, extraIds: [] }],
    },
    { source: "PANEL", now: new Date() }
  )
  const late = new Date(Date.now() - 1000)
  await prisma.printJob.updateMany({ where: { orderId: order.id }, data: { status: "PRINTING", claimedAt: late, leaseUntil: late } })
  const body = await (await queue(new Request("http://localhost/x"))).json()
  expect(body.orders.find((o: { id: number }) => o.id === order.id).print).toMatchObject({ status: "CHECK" })
})
test("fila chega mesmo se a situação da impressora falhar", async () => {
  vi.spyOn(admin, "getPrinterStatus").mockRejectedValue(new Error("banco fora"))
  const logged = vi.spyOn(console, "error").mockImplementation(() => {})
  const res = await queue(new Request("http://localhost/x"))
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body.printer).toBeNull()
  expect(Array.isArray(body.orders)).toBe(true)
  expect(logged).toHaveBeenCalledTimes(1)
})
