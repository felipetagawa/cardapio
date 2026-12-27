import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { loadCatalog, type Catalog } from "@/lib/catalog"
import { applyOrderAction, createOrder, setStoreOpen } from "@/lib/orders/service"
import prisma from "@/lib/prisma"
import { getHeldInput, launchHeld, listHeld } from "@/lib/shortcut/panel"
import { understandChat, understandSnap } from "@/lib/voice/gemini"
import { countWaiting, getConversation, getDraftInput, launchFromPanel } from "@/lib/whatsapp/panel"
import { runConversation } from "@/lib/whatsapp/run"
import { saveIncoming } from "@/lib/whatsapp/store"
import { QUIET_MS } from "@/lib/whatsapp/step"
import { processSnap } from "../fixtures/snap"
import type { Reading } from "../fixtures/whatsappChats"
import { toRaw } from "../fixtures/whatsappRun"
import { resetDevices, resetPrinting, resetWhatsapp } from "./db"

// O mesmo pedido pode chegar pelos dois caminhos: a conversa que o sistema lê e o print dos dois
// toques. Tem que dar um pedido só, em qualquer ordem.

vi.mock("@/lib/voice/gemini", async (original) => ({ ...(await original<object>()), understandChat: vi.fn(), understandSnap: vi.fn() }))

const usage = { promptTokens: 1, outputTokens: 1, totalTokens: 2 }
const PHONE = "5517999990000"
const address = { street: "Rua Sete de Setembro", number: "115" }
const FULL: Reading = { items: [{ name: "Pizza", quantity: 2 }], address, paymentMethod: "PIX" }
const MORE: Reading = { ...FULL, items: [{ name: "Pizza", quantity: 4 }] }
const PICKUP: Reading = { items: [{ name: "Pizza", quantity: 2 }], pickup: true, paymentMethod: "PIX" }

let catalog: Catalog
let count = 0

/** Mensagem no WhatsApp, já lida pelo sistema. O nome do perfil não é o nome salvo no celular da loja. */
async function chat(r: Reading, { phone = PHONE, name = "Mari", text = "quero 2 de pizza" } = {}): Promise<number> {
  const id = (await saveIncoming({ contact: phone, phone, name, waId: `in.${++count}`, text, media: null, sentAt: null, reactionTo: null }, new Date()))!
  vi.mocked(understandChat).mockResolvedValueOnce({ raw: toRaw(r, catalog), usage })
  await runConversation(id, Date.now() + QUIET_MS + 1_000)
  return id
}
const tap = async (id: number) => {
  const { seen, seq } = await getConversation(id)
  return launchFromPanel(id, { seen, seq }, null, new Date())
}
/** Dois toques atrás do iPhone. */
function snap(r: Reading, title = "Maria Pastel"): Promise<string> {
  const raw = { ...(toRaw(r, catalog) as object), contactTitle: title, transcript: "cliente: 2 pizza", unread: "NENHUM", cutStart: false }
  vi.mocked(understandSnap).mockResolvedValue({ raw, usage })
  return processSnap({ data: Buffer.from(`print ${++count}`), mimeType: "image/jpeg" }, "aparelho-1", new Date())
}
const orders = () => prisma.order.findMany({ orderBy: { id: "asc" } })
const state = async (id: number) => (await prisma.waConversation.findUniqueOrThrow({ where: { id } })).state
const direct = (on: boolean) => prisma.storeSetting.update({ where: { id: 1 }, data: { snapAutoLaunch: on } })

beforeEach(async () => {
  for (const [k, v] of Object.entries({ WHATSAPP_VERIFY_TOKEN: "v", WHATSAPP_APP_SECRET: "s", GEMINI_API_KEY: "k" })) vi.stubEnv(k, v)
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.mocked(understandChat).mockReset()
  vi.mocked(understandSnap).mockReset()
  await prisma.shortcutRead.deleteMany()
  await resetPrinting()
  await resetWhatsapp()
  await resetDevices()
  await setStoreOpen(true)
  catalog = await loadCatalog()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test("lançado pelo WhatsApp e depois os dois toques: avisa e não cria outro", async () => {
  await tap(await chat(FULL))
  expect(await snap(FULL)).toBe("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  expect(await orders()).toHaveLength(1)
  expect(await listHeld(new Date())).toMatchObject([{ note: "esse já entrou, é o nº 1" }])
})

test("dois toques e depois a conversa, que já estava pronta: ela sai da lista com o mesmo número", async () => {
  const id = await chat(FULL)
  const { seen, seq } = await getConversation(id)
  expect(await countWaiting(new Date())).toBe(1)
  expect(await snap(FULL)).toMatch(/^✅ Nº 1 · Maria Pastel/)
  expect(await getConversation(id)).toMatchObject({ state: "DONE", orderNumber: 1 })
  expect(await countWaiting(new Date())).toBe(0)
  // Toque em Lançar com a tela velha.
  await expect(launchFromPanel(id, { seen, seq }, null, new Date())).rejects.toThrow()
  expect(await orders()).toHaveLength(1)
})

test("dois toques antes de o sistema ler a conversa: ela é lida e já fica como lançada", async () => {
  const id = (await saveIncoming({ contact: PHONE, phone: PHONE, name: "Mari", waId: "in.cedo", text: "2 de pizza", media: null, sentAt: null, reactionTo: null }, new Date()))!
  await snap(FULL)
  vi.mocked(understandChat).mockResolvedValueOnce({ raw: toRaw(FULL, catalog), usage })
  await runConversation(id, Date.now() + QUIET_MS + 1_000)
  expect(await getConversation(id)).toMatchObject({ state: "DONE", orderNumber: 1 })
  expect(await orders()).toHaveLength(1)
})

test("a mensagem chega ao sistema segundos depois dos dois toques: ainda é o mesmo pedido", async () => {
  const sentAt = new Date()
  await snap(FULL)
  const id = (await saveIncoming({ contact: PHONE, phone: PHONE, name: "Mari", waId: "in.tarde", text: "2 de pizza", media: null, sentAt, reactionTo: null }, new Date(Date.now() + 5_000)))!
  vi.mocked(understandChat).mockResolvedValueOnce({ raw: toRaw(FULL, catalog), usage })
  await runConversation(id, Date.now() + QUIET_MS + 6_000)
  expect(await getConversation(id)).toMatchObject({ state: "DONE", orderNumber: 1 })
  expect(await orders()).toHaveLength(1)
})

test("os dois ao mesmo tempo: um pedido só", async () => {
  for (let i = 0; i < 5; i++) {
    await prisma.shortcutRead.deleteMany()
    await resetWhatsapp()
    await setStoreOpen(true)
    const id = await chat(FULL)
    await Promise.allSettled([tap(id), snap(FULL)])
    expect(await orders()).toHaveLength(1)
    expect(await state(id)).toBe("DONE")
  }
})

test("mesmo endereço, itens diferentes: ninguém lança sozinho, os dois lados avisam", async () => {
  await tap(await chat(FULL))
  expect(await snap(MORE)).toBe("❌ NÃO IMPRIMIU. Maria Pastel já tem o nº 1. Mude no painel.")
  expect(await orders()).toHaveLength(1)
  expect(await listHeld(new Date())).toMatchObject([{ missing: ["já tem o nº 1"] }])
})

test("conversa pronta com itens diferentes do print que entrou: pede conferência", async () => {
  const id = await chat(MORE)
  await snap(FULL)
  expect(await getConversation(id)).toMatchObject({ state: "NEEDS_YOU", reason: "Parece o nº 1, que entrou pelo print. Confira antes de lançar.", order: { missing: [] } })
  // Quem conferiu e quer mesmo assim, lança.
  expect((await tap(id)).number).toBe(2)
})

test("retirada: sem endereço para comparar, só o telefone ou o nome garantem que é o mesmo", async () => {
  await tap(await chat(PICKUP))
  expect(await snap(PICKUP, "+55 17 99999-0000")).toBe("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  expect(await snap(PICKUP, "Mari")).toBe("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  expect(await snap(PICKUP, "Maria Pastel")).toBe("❌ NÃO IMPRIMIU. Maria Pastel: parece igual ao nº 1.")
  expect(await orders()).toHaveLength(1)
})

test("dois clientes diferentes: entram os dois", async () => {
  await tap(await chat(FULL))
  expect(await snap({ ...FULL, address: { street: "Rua Quinze de Novembro", number: "30" } }, "João")).toMatch(/^✅ Nº 2 · João/)
  expect(await snap({ ...PICKUP, items: [{ name: "Frango" }] }, "Bia")).toMatch(/^✅ Nº 3 · Bia/)
  expect(await orders()).toHaveLength(3)
})

test("mesmo nome, telefones diferentes: são duas pessoas", async () => {
  await snap(PICKUP, "+55 17 98888-0000")
  const id = await chat({ ...PICKUP, items: [{ name: "Frango" }] })
  expect(await state(id)).toBe("READY")
})

test("cancelado não conta", async () => {
  const order = await tap(await chat(FULL))
  await applyOrderAction(order.id, "cancel")
  expect(await snap(FULL)).toMatch(/^✅ Nº 2 · Maria Pastel/)
})

test("o pedido seguinte do mesmo cliente, na mesma noite, não some", async () => {
  await snap(FULL)
  const id = await chat(FULL, { text: "manda mais 2 de pizza no mesmo endereço" })
  // O print entrou antes desta mensagem: é outro pedido.
  expect(await state(id)).toBe("READY")
  expect((await tap(id)).number).toBe(2)
})

test("cliente que cancela depois do print não é dado como lançado", async () => {
  const id = (await saveIncoming({ contact: PHONE, phone: PHONE, name: "Mari", waId: "in.cancela", text: "2 de pizza. ah não, cancela", media: null, sentAt: null, reactionTo: null }, new Date()))!
  await snap(FULL)
  vi.mocked(understandChat).mockResolvedValueOnce({ raw: toRaw({ ...FULL, intent: "CANCELAR" }, catalog), usage })
  await runConversation(id, Date.now() + QUIET_MS + 1_000)
  expect(await getConversation(id)).toMatchObject({ state: "NEEDS_YOU", reason: "Quer cancelar." })
})

test("print esperando na faixa: sai dela quando a conversa é lançada", async () => {
  await direct(false)
  const id = await chat(FULL)
  expect(await snap(FULL)).toContain("confira na Fila.")
  expect(await listHeld(new Date())).toHaveLength(1)
  await tap(id)
  expect(await listHeld(new Date())).toEqual([])
  expect(await orders()).toHaveLength(1)
})

test("lançado pela faixa: a conversa sai da lista", async () => {
  await direct(false)
  const id = await chat(FULL)
  await snap(FULL)
  const [held] = await listHeld(new Date())
  await launchHeld(held.id, (await getHeldInput(held.id)).input!, new Date())
  expect(await getConversation(id)).toMatchObject({ state: "DONE", orderNumber: 1 })
  expect(await orders()).toHaveLength(1)
})

test("print sem o número, completado à mão, igual a um que já entrou: avisa em vez de duplicar", async () => {
  await tap(await chat(FULL))
  await snap({ ...FULL, address: { street: address.street } })
  const [held] = await listHeld(new Date())
  const { input } = await getHeldInput(held.id)
  await expect(launchHeld(held.id, { ...input!, address: "Rua Sete de Setembro, 115" }, new Date())).rejects.toThrow("Igual ao nº 1, que já entrou hoje.")
  expect(await orders()).toHaveLength(1)
  expect(await listHeld(new Date())).toHaveLength(1)
})

test("corrigido na tela da conversa e igual ao print que entrou no meio: o mesmo pedido", async () => {
  const id = await chat({ ...FULL, address: { street: address.street } })
  const { input, seen, seq } = await getDraftInput(id)
  await snap(FULL)
  const order = await launchFromPanel(id, { seen, seq }, { ...input!, address: "Rua Sete de Setembro, 115" }, new Date())
  expect(order.number).toBe(1)
  expect(await orders()).toHaveLength(1)
})

test("pedido do site e depois os dois toques na mensagem dele: não duplica", async () => {
  const id = catalog.products.find((p) => p.name === "Pizza")!.id
  await createOrder(
    {
      customerName: "Maria", customerPhone: PHONE, pickup: false, address: "Rua Sete de Setembro, 115", neighborhood: null, lat: null, lng: null, addressInCity: false,
      note: null, paymentMethod: "PIX", split: null, changeFor: null, paid: false, items: [{ productId: id, quantity: 2, extraIds: [], removals: [] }],
    },
    { source: "WEB" }
  )
  expect(await snap(FULL)).toBe("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  expect(await orders()).toHaveLength(1)
})
