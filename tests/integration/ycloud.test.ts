import { createHmac } from "node:crypto"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { POST } from "@/app/api/whatsapp/ycloud/route"
import { loadCatalog, type Catalog } from "@/lib/catalog"
import { setStoreOpen } from "@/lib/orders/service"
import prisma from "@/lib/prisma"
import { understandChat } from "@/lib/voice/gemini"
import { countWaiting, getConversation, launchFromPanel, reread } from "@/lib/whatsapp/panel"
import { runConversation } from "@/lib/whatsapp/run"
import { QUIET_MS } from "@/lib/whatsapp/step"
import type { Reading } from "../fixtures/whatsappChats"
import { toRaw } from "../fixtures/whatsappRun"
import { resetPrinting, resetWhatsapp } from "./db"

vi.mock("@/lib/voice/gemini", async (original) => ({ ...(await original<object>()), understandChat: vi.fn() }))
vi.mock("@/lib/whatsapp/background", async (original) => ({ ...(await original<object>()), settle: async () => {} }))

const ai = vi.mocked(understandChat)
const usage = { promptTokens: 1, outputTokens: 1, totalTokens: 2 }
const NO_ADDRESS: Reading = { items: [{ name: "Pizza", quantity: 2 }], paymentMethod: "PIX" }
const FULL: Reading = { ...NO_ADDRESS, address: { street: "Rua Sete de Setembro", number: "115" } }
let catalog: Catalog
let count = 0

function post(body: object, secret = "whsec_teste") {
  const raw = JSON.stringify(body)
  const signature = `t=1,s=${createHmac("sha256", secret).update(`1.${raw}`).digest("hex")}`
  return POST(new Request("http://localhost/api/whatsapp/ycloud", { method: "POST", body: raw, headers: { "YCloud-Signature": signature } }))
}
const CUSTOMER = "+5517999990000"
const clientSays = (text: string, over: object = {}) =>
  ({ type: "whatsapp.inbound_message.received", whatsappInboundMessage: { wamid: `in.${++count}`, from: CUSTOMER, customerProfile: { name: "Ana" }, sendTime: new Date().toISOString(), type: "text", text: { body: text }, ...over } })
const shopSays = (text: string, over: object = {}) =>
  ({ type: "whatsapp.smb.message.echoes", whatsappMessage: { wamid: `out.${++count}`, from: "+5517900000000", to: CUSTOMER, sendTime: new Date().toISOString(), type: "text", text: { body: text }, ...over } })
const talk = async (...events: object[]) => {
  for (const e of events) expect((await post(e)).status).toBe(200)
}
const only = () => prisma.waConversation.findFirstOrThrow()
async function step(r?: Reading) {
  const { id } = await only()
  if (r) ai.mockResolvedValueOnce({ raw: toRaw(r, catalog), usage })
  await runConversation(id, Date.now() + QUIET_MS + 1_000)
  return getConversation(id)
}

beforeEach(async () => {
  for (const k of ["WHATSAPP_VERIFY_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"]) vi.stubEnv(k, "")
  vi.stubEnv("YCLOUD_WEBHOOK_SECRET", "whsec_teste")
  vi.stubEnv("GEMINI_API_KEY", "k")
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  ai.mockReset()
  await prisma.shortcutRead.deleteMany()
  await resetPrinting()
  await resetWhatsapp()
  await setStoreOpen(true)
  catalog = await loadCatalog()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test("assinatura errada não entra, e o aviso repetido não duplica", async () => {
  const event = clientSays("2 de pizza")
  expect((await post(event, "outro")).status).toBe(401)
  expect(await prisma.waMessage.count()).toBe(0)
  await talk(event, event)
  const reply = shopSays("oi")
  await talk(reply, reply)
  expect(await prisma.waMessage.count()).toBe(2)
})

test("a loja pergunta o endereço no meio: a IA lê os dois lados e o pedido fica pronto para o toque", async () => {
  await talk(clientSays("2 de pizza no pix"), shopSays("Boa noite! Qual o endereço?"))
  expect(await step(NO_ADDRESS)).toMatchObject({ state: "NEEDS_YOU", reason: "Falta informação." })
  await talk(clientSays("rua sete de setembro 115"), shopSays("Anotado, uns 40 minutos"))
  const c = await step(FULL)
  expect(ai.mock.calls[1][0].map((m) => m.de)).toEqual(["cliente", "loja", "cliente", "loja"])
  expect(c).toMatchObject({ state: "READY", order: { missing: [] } })
  expect(await prisma.order.count()).toBe(0)

  const order = await launchFromPanel(c.id, { seen: c.seen, seq: c.seq }, null, new Date())
  expect(order).toMatchObject({ source: "WHATSAPP", customerName: "Ana", customerPhone: "5517999990000" })
  // Depois de lançado, a conversa segue sem chamar ninguém.
  await talk(shopSays("Saiu pra entrega"), clientSays("obrigada!"))
  expect(await step()).toMatchObject({ state: "DONE", orderNumber: 1 })
  await talk(clientSays("vocês abrem amanhã?"))
  expect(await step({ questions: [{ topic: "HORARIO", heard: "abrem amanhã?" }], intent: "PERGUNTA" })).toMatchObject({ state: "DONE" })
  expect(await countWaiting(new Date())).toBe(0)
})

test("assunto que não é pedido não aparece como pendente", async () => {
  await talk(clientSays("oi, tudo bem? amanhã tem reunião"))
  expect(await step({ intent: "OUTRO" })).toMatchObject({ state: "IDLE", reason: null })
  expect(await countWaiting(new Date())).toBe(0)
})

test("mensagem da loja para quem não escreveu não cria conversa", async () => {
  await talk(shopSays("Hoje tem pastel!"))
  expect(await prisma.waConversation.count()).toBe(0)
})

test("cliente que cancela depois de lançado chama alguém", async () => {
  await talk(clientSays("pedido completo"))
  const c = await step(FULL)
  await launchFromPanel(c.id, { seen: c.seen, seq: c.seq }, null, new Date())
  await talk(clientSays("cancela por favor"))
  expect(await step({ intent: "CANCELAR" })).toMatchObject({ state: "NEEDS_YOU", reason: "Quer cancelar." })
})

test("áudio do cliente chama alguém; foto da loja não atrapalha", async () => {
  await talk(clientSays("pedido completo"), shopSays("", { type: "image", image: { caption: "chave do pix" } }))
  expect(await step(FULL)).toMatchObject({ state: "READY" })
  await talk(clientSays("", { type: "audio", audio: {} }))
  const c = await step()
  expect(c).toMatchObject({ state: "NEEDS_YOU", reason: "Mandou áudio, foto ou outro arquivo." })
  await reread(c.id, new Date())
  expect(await step(FULL)).toMatchObject({ state: "READY" })
})
