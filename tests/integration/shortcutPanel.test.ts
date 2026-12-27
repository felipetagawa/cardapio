import { beforeEach, expect, test, vi } from "vitest"
import { POST as action } from "@/app/api/admin/atalho/[id]/route"
import { GET as queue } from "@/app/api/admin/queue/route"
import { loadCatalog } from "@/lib/catalog"
import { listQueue } from "@/lib/orders/service"
import prisma from "@/lib/prisma"
import { getPrinterStatus, printerAction } from "@/lib/printing/admin"
import { discardHeld, getHeldInput, launchHeld, listHeld, purgeOldReads } from "@/lib/shortcut/panel"
import * as panel from "@/lib/shortcut/panel"
import type { Reading } from "../fixtures/whatsappChats"
import { processSnap } from "../fixtures/snap"
import { toRaw } from "../fixtures/whatsappRun"
import { resetDevices, resetOrders, resetPrinting } from "./db"
import { signIn, signOut } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))
const understandSnap = vi.fn()
vi.mock("@/lib/voice/gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/voice/gemini")>()),
  understandSnap: (...args: unknown[]) => understandSnap(...args),
}))

const catalog = await loadCatalog()
const usage = { promptTokens: 1, outputTokens: 1, totalTokens: 2 }
const address = { street: "Rua Sete de Setembro", number: "115" }
const full: Reading = { items: [{ name: "Pizza" }], address, paymentMethod: "PIX" }
const noNumber: Reading = { ...full, address: { street: address.street } }
const NOW = new Date("2026-12-24T22:00:00Z")
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
let images = 0

/** Um print de verdade, lido pela IA de mentira. */
async function snap(r: Reading | Error, title = "Maria", now = NOW) {
  // Vale para as duas leituras: um print segurado do mesmo contato faz ler de novo, juntando.
  if (r instanceof Error) understandSnap.mockRejectedValue(r)
  else understandSnap.mockResolvedValue({ raw: { ...(toRaw(r, catalog) as object), contactTitle: title, transcript: "conversa", unread: "NENHUM", cutStart: false }, usage })
  await processSnap({ data: Buffer.from(`faixa ${++images}`), mimeType: "image/jpeg" }, "aparelho-1", now)
  return prisma.shortcutRead.findFirstOrThrow({ orderBy: { id: "desc" } })
}
const post = (id: number | string, body: unknown) =>
  action(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }), { params: { id: String(id) } })

beforeEach(async () => {
  await prisma.shortcutRead.deleteMany()
  await resetPrinting()
  await resetOrders()
  await resetDevices()
  signOut()
  vi.stubEnv("GEMINI_API_KEY", "teste")
  understandSnap.mockReset()
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
})

test("a faixa também vira com o dia", async () => {
  await snap(noNumber, "Maria", new Date("2026-12-25T05:50:00-03:00"))
  expect(await listHeld(new Date("2026-12-25T05:59:00-03:00"))).toHaveLength(1)
  expect(await listHeld(new Date("2026-12-25T06:00:00-03:00"))).toEqual([])
})

test("segurado, não lido e sem pedido aparecem; lançado não; o mais antigo primeiro", async () => {
  await snap(new Error("caiu"), "", at(1))
  await snap(noNumber, "Maria", NOW)
  await snap(full, "Bia", at(2))
  await snap({}, "", at(3))
  expect(await listHeld(at(5))).toEqual([
    { id: expect.any(Number), who: "Maria", missing: ["falta o número da casa"], warnings: [], note: null, failed: false, at: NOW.toISOString() },
    { id: expect.any(Number), who: null, missing: [], warnings: [], note: null, failed: true, at: at(1).toISOString() },
    { id: expect.any(Number), who: null, missing: [], warnings: [], note: "não achei pedido", failed: false, at: at(3).toISOString() },
  ])
  expect(await listHeld(at(13 * 60))).toEqual([])
})

test("leitura que morreu no meio aparece como não lida depois de um minuto", async () => {
  await prisma.shortcutRead.create({ data: { deviceId: "a", imageHash: "h1", createdAt: NOW } })
  await prisma.shortcutRead.create({ data: { deviceId: "a", imageHash: "h2", createdAt: NOW, status: "LAUNCHING", contactKey: "nome:ana", contactTitle: "Ana" } })
  expect(await listHeld(at(0.5))).toEqual([])
  expect((await listHeld(at(2))).map((p) => p.failed)).toEqual([true, true])
})

test("abrir traz itens, endereço e pagamento lidos", async () => {
  const row = await snap({ ...noNumber, paid: true }, "+55 17 90000-0001")
  const pizza = catalog.products.find((p) => p.name === "Pizza")!
  expect(await getHeldInput(row.id)).toMatchObject({
    who: "+55 17 90000-0001",
    missing: ["falta o número da casa"],
    input: {
      customerName: null, customerPhone: "5517900000001", pickup: false, address: "Rua Sete de Setembro", paymentMethod: "PIX", paid: false,
      chargeDelivery: true, items: [{ productId: pizza.id, quantity: 1, extraIds: [], removals: [] }],
    },
  })
  const failed = await snap(new Error("caiu"))
  expect(await getHeldInput(failed.id)).toEqual({ input: null, who: null, missing: [], warnings: [], lastAddresses: [] })
})

test("com impressão direta desligada, o aviso de Pix vai no iPhone, na faixa e na tela", async () => {
  await printerAction("snapAuto", false, NOW)
  const row = await snap({ ...full, paid: true })
  expect(row.notice).toContain("confira na Fila. Diz que pagou: confira o Pix.")
  expect(await listHeld(NOW)).toMatchObject([{ missing: [], warnings: ["Diz que pagou: confira o Pix."] }])
  expect(await getHeldInput(row.id)).toMatchObject({ warnings: ["Diz que pagou: confira o Pix."], input: { paid: false } })
})

test("print segurado antes de existirem os avisos continua abrindo", async () => {
  const row = await snap(noNumber)
  const { warnings, ...old } = row.draft as Record<string, unknown>
  await prisma.shortcutRead.update({ where: { id: row.id }, data: { draft: old as object } })
  expect(await listHeld(NOW)).toMatchObject([{ warnings: [] }])
  expect((await getHeldInput(row.id)).input).not.toBeNull()
})

test("lançar duas vezes cria um pedido e tira da faixa", async () => {
  const row = await snap(noNumber)
  const input = { ...(await getHeldInput(row.id)).input!, address: "Rua Sete de Setembro, 115" }
  const first = await launchHeld(row.id, input, NOW)
  expect(first).toMatchObject({ source: "SHORTCUT", stage: "QUEUED", customerName: "Maria" })
  expect((await launchHeld(row.id, input, at(1))).id).toBe(first.id)
  expect(await listQueue(NOW)).toHaveLength(1)
  expect(await listHeld(at(2))).toEqual([])
  expect(await prisma.shortcutRead.findMany()).toMatchObject([{ status: "LAUNCHED", orderId: first.id }])
})

test("o print que já saiu da faixa não vira pedido por uma tela antiga", async () => {
  const row = await snap(noNumber)
  const input = { ...(await getHeldInput(row.id)).input!, address: "Rua Sete de Setembro, 115" }
  await snap(noNumber, "Maria", at(1)) // o print novo do contato fecha o anterior
  await expect(launchHeld(row.id, input, at(2))).rejects.toThrow("Esse print já saiu da faixa. Confira na Fila.")
  expect(await listQueue(NOW)).toHaveLength(0)
})

test("descartar tira da faixa", async () => {
  const row = await snap(noNumber)
  await discardHeld(row.id)
  await discardHeld(row.id)
  expect(await listHeld(NOW)).toEqual([])
  expect((await prisma.shortcutRead.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("CLOSED")
})

test("sem pedido: diz de quem é, não abre e sai ao descartar", async () => {
  const row = await snap({}, "Maria")
  expect(await listHeld(NOW)).toMatchObject([{ id: row.id, who: "Maria", note: "não achei pedido", failed: false }])
  expect((await getHeldInput(row.id)).input).toBeNull()
  await discardHeld(row.id)
  expect(await listHeld(NOW)).toEqual([])
})

test("sem pedido e depois um print bom do mesmo contato: a linha antiga sai sozinha", async () => {
  await snap({}, "Maria")
  await snap({}, "Maria", at(1))
  expect(await listHeld(at(1))).toHaveLength(1)
  await snap({}, "Bia", at(1))
  await snap(full, "Maria", at(2))
  expect(await listHeld(at(2))).toMatchObject([{ who: "Bia" }])
})

test("sem pedido há mais de 15 minutos não some por causa de outro print com o mesmo nome", async () => {
  await snap({}, "Maria")
  await snap(full, "Maria", at(16))
  expect(await listHeld(at(16))).toMatchObject([{ who: "Maria", note: "não achei pedido" }])
})

test("pedido que já entrou aparece na faixa, com o aviso do Pix", async () => {
  await snap(full)
  await snap({ ...full, paid: true }, "Maria", at(1))
  expect(await listHeld(at(1))).toMatchObject([{ who: "Maria", note: "esse já entrou, é o nº 1", warnings: ["Diz que pagou: confira o Pix."] }])
})

test("lançado direto com aviso de Pix: aparece na faixa, e descartar não deixa o pedido repetir", async () => {
  const row = await snap({ ...full, paid: true })
  expect(await listHeld(NOW)).toMatchObject([{ who: "Maria", note: "entrou com o nº 1", warnings: ["Diz que pagou: confira o Pix."], failed: false }])
  await discardHeld(row.id)
  expect(await listHeld(NOW)).toEqual([])
  expect((await snap(full, "Maria", at(1))).notice).toBe("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  expect(await listQueue(NOW)).toHaveLength(1)
})

test("leituras com mais de 7 dias são apagadas; o pedido fica", async () => {
  await snap(full, "Bia", at(-8 * 24 * 60))
  await snap(noNumber, "Maria", at(-6 * 24 * 60))
  await purgeOldReads(NOW)
  expect((await prisma.shortcutRead.findMany()).map((r) => r.contactTitle)).toEqual(["Maria"])
  expect(await prisma.order.count()).toBe(1)
})

test("a Fila traz a faixa; se ela falhar, a fila chega mesmo assim", async () => {
  await signIn("Celular da Fila")
  await snap(noNumber, "Maria", new Date())
  const get = async () => (await queue(new Request("http://localhost/api/admin/queue"))).json()
  expect((await get()).heldPrints).toMatchObject([{ who: "Maria" }])
  vi.spyOn(panel, "listHeld").mockRejectedValueOnce(new Error("banco"))
  const body = await get()
  expect([body.heldPrints, body.orders]).toEqual([[], []])
})

test("pela rota: lançar, descartar e ações inválidas", async () => {
  const a = await snap(noNumber, "Maria")
  const b = await snap(noNumber, "Bia")
  expect((await post(a.id, { action: "discard" })).status).toBe(401)
  await signIn("Celular da Fila")
  const input = { ...(await getHeldInput(b.id)).input!, address: "Rua Sete de Setembro, 115" }
  const launched = await post(b.id, { action: "launch", order: input })
  expect(launched.status).toBe(201)
  expect((await launched.json()).order).toMatchObject({ number: 1, source: "SHORTCUT" })
  expect(await (await post(a.id, { action: "discard" })).json()).toEqual({ ok: true })
  for (const bad of [{}, { action: "apagar" }, { action: "launch" }]) expect((await post(a.id, bad)).status).toBe(400)
  expect((await post("x", { action: "discard" })).status).toBe(400)
  expect((await post(999_999, { action: "launch", order: input })).status).toBe(404)
})

test("imprimir direto: começa ligado e só aceita ligado ou desligado", async () => {
  expect((await getPrinterStatus(NOW)).snapAutoLaunch).toBe(true)
  await expect(printerAction("snapAuto", "sim", NOW)).rejects.toThrow("Informe ligado ou desligado")
  expect(await printerAction("snapAuto", false, NOW)).toEqual({ snapAutoLaunch: false })
  expect((await getPrinterStatus(NOW)).snapAutoLaunch).toBe(false)
  await prisma.printStation.create({ data: { tokenHash: "x" } })
  expect((await getPrinterStatus(NOW)).snapAutoLaunch).toBe(false)
})

test("falta o endereço: sugere todos os que já pediram com esse nome, sem repetir nem preencher", async () => {
  const other = { ...full, address: { street: "Rua Nova", number: "20" } }
  await snap(full, "Maria", at(-9 * 24 * 60))
  await snap(other, "Maria", at(-3 * 24 * 60))
  await snap({ ...full, address: { street: "R. Sete de Setembro", number: "115" } }, "Maria", at(-2 * 24 * 60))
  await snap({ ...full, address: { street: "Rua C", number: "3" } }, "Marta", at(-24 * 60))
  const held = await getHeldInput((await snap({ ...full, address: undefined }, "Maria")).id)
  expect(held.input!.address).toBeNull()
  expect(held.lastAddresses.map((a) => a.at)).toEqual([at(-2 * 24 * 60).toISOString(), at(-3 * 24 * 60).toISOString()])
  expect(held.lastAddresses[1]).toMatchObject({ name: "Maria", address: "Rua Nova, 20" })
})

test("não sugere endereço quando o print já tem um, nem para contato novo", async () => {
  await snap(full, "Carlos", at(-2 * 24 * 60))
  expect((await getHeldInput((await snap(noNumber, "Carlos")).id)).lastAddresses).toEqual([])
  expect((await getHeldInput((await snap({ ...full, address: undefined }, "Bia")).id)).lastAddresses).toEqual([])
})
