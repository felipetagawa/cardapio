import { createHmac } from "node:crypto"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { loadCatalog, type Catalog } from "@/lib/catalog"
import prisma from "@/lib/prisma"
import { understandChat, VoiceUpstreamError } from "@/lib/voice/gemini"
import { catchUp } from "@/lib/whatsapp/background"
import { countWaiting, dismiss, getConversation, getDraftInput, launchFromPanel, listConversations, reread, saveSettings } from "@/lib/whatsapp/panel"
import type { Incoming } from "@/lib/whatsapp/provider"
import { runConversation } from "@/lib/whatsapp/run"
import { purgeOld, saveFailure, saveIncoming } from "@/lib/whatsapp/store"
import { GIVE_UP_AFTER_MS, QUIET_MS, REMIND_AFTER_MS } from "@/lib/whatsapp/step"
import { GET as verify, POST as webhook } from "@/app/api/whatsapp/webhook/route"
import { GET as detail, POST as act } from "@/app/api/admin/whatsapp/[id]/route"
import { PUT as settingsRoute } from "@/app/api/admin/whatsapp/route"
import { GET as queue } from "@/app/api/admin/queue/route"
import { toRaw } from "../fixtures/whatsappRun"
import type { Reading } from "../fixtures/whatsappChats"
import { resetPrinting, resetWhatsapp } from "./db"
import { signIn, signOut } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))
vi.mock("@/lib/voice/gemini", async (original) => ({ ...(await original<object>()), understandChat: vi.fn() }))
// O webhook marca a leitura para depois da resposta; aqui cada teste dá o passo na mão.
vi.mock("@/lib/whatsapp/background", async (original) => ({ ...(await original<object>()), settle: vi.fn().mockResolvedValue(undefined) }))

const usage = { promptTokens: 1, outputTokens: 1, totalTokens: 2 }
const ai = vi.mocked(understandChat)
const sent: string[] = []
let catalog: Catalog
let count = 0

const says = (r: Reading) => ai.mockResolvedValueOnce({ raw: toRaw(r, catalog), usage })
const incoming = (text: string, over: Partial<Incoming> = {}): Incoming => ({
  contact: "551799990000", phone: "5517999990000", name: "Ana", waId: `in.${++count}`, text, media: null, sentAt: null, reactionTo: null, ...over,
})
const receive = async (text: string, over: Partial<Incoming> = {}) => (await saveIncoming(incoming(text, over), new Date()))!
/** Passa o silêncio e dá um passo. */
const step = (id: number, later = QUIET_MS + 1_000) => runConversation(id, Date.now() + later)
const conversation = (id: number) => prisma.waConversation.findUniqueOrThrow({ where: { id } })
const settings = (data: { isOpen?: boolean; waReplies?: boolean; waClientConfirms?: boolean }) =>
  prisma.storeSetting.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } })
const launch = async (id: number) => {
  const { seen, seq } = await getConversation(id)
  return launchFromPanel(id, { seen, seq }, null, new Date())
}

const FULL: Reading = { items: [{ name: "Carne moída c/ Catupiry", quantity: 2 }], address: { street: "Rua Sete de Setembro", number: "115" }, paymentMethod: "PIX" }
const NO_ADDRESS: Reading = { items: [{ name: "Pizza", quantity: 1 }], paymentMethod: "PIX" }

beforeEach(async () => {
  for (const [k, v] of Object.entries({ WHATSAPP_VERIFY_TOKEN: "v", WHATSAPP_APP_SECRET: "s", WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "111", GEMINI_API_KEY: "k" })) vi.stubEnv(k, v)
  sent.length = 0
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)).text.body)
    return new Response(JSON.stringify({ messages: [{ id: `out.${++count}` }] }))
  }))
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  ai.mockReset()
  await resetWhatsapp()
  await resetPrinting()
  await settings({ isOpen: true })
  catalog = await loadCatalog()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// --- entrada

const signed = (body: object, secret = "s") => {
  const raw = JSON.stringify(body)
  return new Request("http://localhost/api/whatsapp/webhook", { method: "POST", body: raw, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}` } })
}
const metaBody = (id: string, body: string) => ({
  entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "111" }, contacts: [{ wa_id: "551799990000", profile: { name: "Ana" } }], messages: [{ from: "551799990000", id, timestamp: "1766500000", type: "text", text: { body } }] } }] }],
})

test("webhook: senha errada, assinatura errada e a mesma mensagem duas vezes", async () => {
  const get = (token: string) => verify(new Request(`http://localhost/x?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`))
  expect([(await get("x")).status, await (await get("v")).text()]).toEqual([403, "42"])
  expect((await webhook(signed(metaBody("w1", "oi"), "outro"))).status).toBe(401)
  expect(await prisma.waMessage.count()).toBe(0)
  for (let i = 0; i < 2; i++) expect((await webhook(signed(metaBody("w1", "oi")))).status).toBe(200)
  expect(await prisma.waMessage.count()).toBe(1)
})

test("cliente novo mandando várias mensagens ao mesmo tempo: entra tudo numa conversa", async () => {
  const same = incoming("repetida")
  await Promise.all([...Array.from({ length: 8 }, (_, i) => receive(`parte ${i}`)), saveIncoming(same, new Date()), saveIncoming(same, new Date())])
  expect([await prisma.waConversation.count(), await prisma.waMessage.count()]).toEqual([1, 9])
  const c = await prisma.waConversation.findFirstOrThrow({ include: { messages: { orderBy: { id: "desc" }, take: 1 } } })
  expect(c.lastMessageId).toBe(c.messages[0].id)
})

// --- só lendo (respostas desligadas)

test("mensagem picada vira um pedido só, lido uma vez, e o toque em Lançar imprime", async () => {
  await prisma.printStation.create({ data: { tokenHash: "x" } })
  await receive("boa noite")
  await receive("ve 2 de carne com catupiry")
  const id = await receive("rua sete de setembro 115 pix")
  // Ainda dentro do silêncio: espera.
  expect(await runConversation(id, Date.now() + 1_000)).toBeGreaterThan(Date.now())
  expect(ai).not.toHaveBeenCalled()

  says(FULL)
  expect(await step(id)).toBeNull()
  expect(ai).toHaveBeenCalledTimes(1)
  expect(ai.mock.calls[0][0].map((m) => m.texto)).toEqual(["boa noite", "ve 2 de carne com catupiry", "rua sete de setembro 115 pix"])
  expect(sent).toEqual([])
  expect(await conversation(id)).toMatchObject({ state: "READY", dueAt: null, lockedUntil: null })
  expect(await countWaiting(new Date())).toBe(1)

  const { seen, seq } = await getConversation(id)
  const order = await launchFromPanel(id, { seen, seq }, null, new Date())
  expect(order).toMatchObject({ source: "WHATSAPP", stage: "QUEUED", customerName: "Ana", customerPhone: "5517999990000", address: "Rua Sete de Setembro, 115", paymentMethod: "PIX", addressNeedsCheck: true })
  expect(await prisma.printJob.count({ where: { orderId: order.id, kind: "NEW", status: "PENDING" } })).toBe(1)
  expect(await conversation(id)).toMatchObject({ state: "DONE", lastOrderId: order.id, draft: null })
  // Segundo toque com a tela velha: o mesmo pedido.
  expect((await launchFromPanel(id, { seen, seq }, null, new Date())).id).toBe(order.id)
  expect(await prisma.order.count()).toBe(1)
})

test("falta endereço: mostra a pergunta, não lança direto, e corrigir na tela lança", async () => {
  const id = await receive("um de pizza no pix")
  says(NO_ADDRESS)
  await step(id)
  const c = await getConversation(id)
  expect(c).toMatchObject({ state: "NEEDS_YOU", reason: "Falta informação.", question: "Qual o endereço pra entrega? Ou vai retirar?", order: { missing: ["Qual o endereço pra entrega? Ou vai retirar?"] } })
  await expect(launch(id)).rejects.toThrow("Falta informação")

  const { input, seen, seq } = await getDraftInput(id)
  expect(input).toMatchObject({ customerPhone: "5517999990000", chargeDelivery: true, items: [{ quantity: 1 }] })
  const order = await launchFromPanel(id, { seen, seq }, { ...input!, address: "Rua A, 10" }, new Date())
  expect(order).toMatchObject({ stage: "QUEUED", address: "Rua A, 10", source: "WHATSAPP" })
  expect((await conversation(id)).state).toBe("DONE")
})

test("chegou mensagem depois do que estava na tela: não lança", async () => {
  const id = await receive("pedido completo")
  says(FULL)
  await step(id)
  const { seen, seq } = await getConversation(id)
  await receive("e mais uma coca")
  await expect(launchFromPanel(id, { seen, seq }, null, new Date())).rejects.toThrow()
  expect(await prisma.order.count()).toBe(0)
})

test("mensagem que chega durante a leitura: joga fora o que leu e lê de novo com tudo", async () => {
  await settings({ waReplies: true })
  const id = await receive("um de pizza no pix")
  ai.mockImplementationOnce(async () => {
    await receive("rua sete de setembro 115")
    return { raw: toRaw(NO_ADDRESS, catalog), usage }
  })
  expect(await step(id)).toBeGreaterThan(Date.now())
  expect(sent).toEqual([])
  says({ ...FULL, items: NO_ADDRESS.items })
  await step(id)
  expect(ai.mock.calls[1][0]).toHaveLength(2)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatch(/Confere pra mim/)
})

test("duas funções na mesma conversa ao mesmo tempo: uma leitura só", async () => {
  const id = await receive("pedido completo")
  ai.mockImplementation(async () => {
    await new Promise((r) => setTimeout(r, 100))
    return { raw: toRaw(FULL, catalog), usage }
  })
  await Promise.all([step(id), step(id), step(id)])
  expect(ai).toHaveBeenCalledTimes(1)
})

// --- respondendo

test("pergunta, resumo e o \"pode\" do cliente: lança uma vez e avisa o número", async () => {
  await settings({ waReplies: true, waClientConfirms: true })
  const id = await receive("um de pizza no pix")
  says(NO_ADDRESS)
  await step(id)
  expect(sent).toEqual(["Qual o endereço pra entrega? Ou vai retirar?"])

  await receive("rua sete de setembro 115")
  says({ ...FULL, items: NO_ADDRESS.items })
  await step(id)
  expect(sent[1]).toMatch(/1x Pizza[\s\S]*Rua Sete de Setembro, 115[\s\S]*Posso mandar fazer\?/)
  // A IA recebe a conversa com o que o sistema perguntou.
  expect(ai.mock.calls[1][0].map((m) => m.de)).toEqual(["cliente", "loja", "cliente"])

  await receive("pode")
  await step(id)
  expect(ai).toHaveBeenCalledTimes(2)
  const orders = await prisma.order.findMany()
  expect(orders).toHaveLength(1)
  expect(orders[0]).toMatchObject({ source: "WHATSAPP", stage: "QUEUED", total: 22 })
  expect(sent[2]).toBe("Anotado! Seu pedido é o #1.")
  expect(await conversation(id)).toMatchObject({ state: "DONE", dueAt: null })

  await receive("obrigada")
  await step(id)
  expect(await conversation(id)).toMatchObject({ state: "DONE", dueAt: null })
  expect(sent).toHaveLength(3)
})

test("modo Só eu: o sim do cliente não lança; o 👍 no resumo vale como sim", async () => {
  await settings({ waReplies: true })
  const id = await receive("pedido completo")
  says(FULL)
  await step(id)
  const summary = await prisma.waMessage.findFirstOrThrow({ where: { from: "system" } })
  expect(await saveIncoming(incoming("❤️", { reactionTo: summary.waId }), new Date())).toBeNull()
  await receive("👍", { reactionTo: summary.waId })
  await step(id)
  expect(await prisma.order.count()).toBe(0)
  expect(await conversation(id)).toMatchObject({ state: "READY", reason: "O cliente já disse sim." })
  await launch(id)
  expect(sent.at(-1)).toBe("Anotado! Seu pedido é o #1.")
})

test("Felipe e cliente confirmam juntos: um pedido só", async () => {
  await settings({ waReplies: true, waClientConfirms: true })
  for (let i = 0; i < 5; i++) {
    await resetWhatsapp()
    await settings({ isOpen: true, waReplies: true, waClientConfirms: true })
    const id = await receive("pedido completo")
    says(FULL)
    await step(id)
    await receive("pode")
    const { seen, seq } = await getConversation(id)
    await Promise.all([step(id), launchFromPanel(id, { seen, seq }, null, new Date())])
    expect(await prisma.order.count()).toBe(1)
    expect((await conversation(id)).state).toBe("DONE")
  }
})

test("sem resposta: um lembrete, e depois chama o Felipe", async () => {
  await settings({ waReplies: true })
  const id = await receive("pedido completo")
  says(FULL)
  await step(id)
  await step(id, REMIND_AFTER_MS + 1_000)
  expect(sent).toHaveLength(2)
  await step(id, GIVE_UP_AFTER_MS + 1_000)
  expect(await conversation(id)).toMatchObject({ state: "NEEDS_YOU", reason: "O cliente parou de responder.", dueAt: null })
  expect(sent).toHaveLength(2)
  // O pedido montado continua ali para lançar.
  expect((await launch(id)).stage).toBe("QUEUED")
})

test("loja fechada: lê, mas não responde nem lança pelo cliente", async () => {
  await settings({ isOpen: false, waReplies: true, waClientConfirms: true })
  const id = await receive("um de pizza no pix")
  says(NO_ADDRESS)
  await step(id)
  expect([sent, (await conversation(id)).state]).toEqual([[], "NEEDS_YOU"])

  await settings({ isOpen: true })
  await receive("rua sete de setembro 115")
  says(FULL)
  await step(id)
  await settings({ isOpen: false })
  await receive("pode")
  await step(id)
  expect(await conversation(id)).toMatchObject({ state: "NEEDS_YOU", reason: "Confirmou com a loja fechada." })
  expect(await prisma.order.count()).toBe(0)
  // O toque do Felipe vale mesmo fechado, como no painel.
  await launch(id)
  expect(await prisma.order.count()).toBe(1)
  expect(sent).toHaveLength(1)
})

test("resposta que não sai ou não chega vira \"precisa de você\", e Ler de novo tenta outra vez", async () => {
  await settings({ waReplies: true })
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: 190 } }), { status: 401 })))
  const id = await receive("pedido completo")
  says(FULL)
  await step(id)
  expect(await conversation(id)).toMatchObject({ state: "NEEDS_YOU", reason: "Não consegui responder. A chave de acesso da Meta venceu ou está errada." })

  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "out.X" }] }))))
  await reread(id, new Date())
  says(FULL)
  await step(id)
  expect(await conversation(id)).toMatchObject({ state: "READY", reason: null })
  // A tentativa que falhou não vai para a IA como se o cliente tivesse recebido.
  expect(ai.mock.calls[1][0]).toHaveLength(1)

  await saveFailure({ waId: "out.X", reason: "Motivo." })
  expect(await conversation(id)).toMatchObject({ state: "NEEDS_YOU", reason: "A resposta não chegou no cliente. Motivo." })
})

// --- casos que vão para o Felipe

test("áudio chama o Felipe; Ler de novo segue sem ele", async () => {
  const id = await receive("pedido completo")
  says(FULL)
  await step(id)
  await receive("", { media: "áudio" })
  await step(id)
  let c = await getConversation(id)
  expect(c).toMatchObject({ state: "NEEDS_YOU", order: { missing: ["Mandou áudio, foto ou outro arquivo."] } })
  expect(c.messages.at(-1)?.text).toBe("[áudio]")
  await expect(launch(id)).rejects.toThrow("Falta informação")

  await reread(id, new Date())
  says(FULL)
  await step(id)
  c = await getConversation(id)
  expect(c).toMatchObject({ state: "READY", order: { missing: [] } })
})

test("Google fora do ar: tenta por uns 2 minutos e chama o Felipe; chave recusada chama na hora", async () => {
  const id = await receive("pedido completo")
  ai.mockRejectedValue(new VoiceUpstreamError("busy", "alta demanda"))
  const waits: number[] = []
  let later: number | undefined
  for (let next = await step(id); next; next = await step(id, later)) {
    const wait = next - Date.now()
    waits.push(Math.round(wait / 1_000))
    later = QUIET_MS + wait + 1_000
  }
  expect(waits).toEqual([5, 15, 30, 60])
  expect(ai).toHaveBeenCalledTimes(5)
  expect(await conversation(id)).toMatchObject({ state: "NEEDS_YOU", reason: "O Google não respondeu. Leia a conversa.", dueAt: null })

  ai.mockRejectedValue(new VoiceUpstreamError("failed", "chave"))
  await receive("oi?")
  await step(id)
  expect(ai).toHaveBeenCalledTimes(6)
  expect((await conversation(id)).state).toBe("NEEDS_YOU")
})

test("mensagem velha entregue agora não é respondida", async () => {
  await settings({ waReplies: true })
  const id = await receive("pedido completo", { sentAt: new Date(Date.now() - 60 * 60_000) })
  await step(id)
  expect(ai).not.toHaveBeenCalled()
  expect(await conversation(id)).toMatchObject({ state: "NEEDS_YOU" })
})

test("segundo pedido no mesmo dia: monta, avisa e deixa lançar", async () => {
  const id = await receive("pedido completo")
  says(FULL)
  await step(id)
  await launch(id)
  await receive("e mais um de pizza")
  says({ ...FULL, items: [{ name: "Pizza", quantity: 1 }] })
  await step(id)
  // A leitura nova não leva as mensagens do pedido que já saiu.
  expect(ai.mock.calls[1][0]).toEqual([{ de: "cliente", texto: "e mais um de pizza" }])
  expect(await conversation(id)).toMatchObject({ state: "NEEDS_YOU", reason: "Já tem pedido de hoje com este telefone." })
  expect((await launch(id)).number).toBe(2)
})

test("conversa parada há horas começa um pedido novo; Encerrar também", async () => {
  const id = await receive("um de pizza")
  says(NO_ADDRESS)
  await step(id)
  await prisma.waConversation.update({ where: { id }, data: { lastMessageAt: new Date(Date.now() - 4 * 60 * 60_000) } })
  await receive("oi, outro pedido")
  expect(await conversation(id)).toMatchObject({ draft: null, reads: 0 })
  says(FULL)
  await step(id)
  expect(ai.mock.calls[1][0]).toHaveLength(1)

  const { seen, seq } = await getConversation(id)
  await dismiss(id, { seen, seq })
  expect(await conversation(id)).toMatchObject({ state: "IDLE", draft: null, dueAt: null })
  expect(await countWaiting(new Date())).toBe(0)
})

test("mensagem que o link monta fica ligada ao pedido do link", async () => {
  const order = await prisma.order.create({ data: { businessDay: (await import("@/lib/domain/businessDay")).businessDay(new Date()), number: 7, stage: "QUEUED", source: "WEB" } })
  const id = await receive("🍴 *NOVO PEDIDO #7*\n\n* 1x Pizza | R$ 17,00")
  await step(id)
  expect(ai).not.toHaveBeenCalled()
  expect(await conversation(id)).toMatchObject({ state: "DONE", lastOrderId: order.id })
  await receive("🍴 *NOVO PEDIDO #99*")
  await step(id)
  expect(await conversation(id)).toMatchObject({ state: "NEEDS_YOU" })
  expect(await prisma.order.count()).toBe(1)
})

test("cliente conhecido, mesmo endereço: vai com o ponto no mapa", async () => {
  await prisma.order.create({ data: { businessDay: "2026-01-01", number: 1, stage: "DELIVERED", customerName: "Ana Paula", customerPhone: "5517999990000", address: "Rua Sete de Setembro, 115", neighborhood: "Centro", lat: -21.05, lng: -49.69 } })
  const id = await receive("pedido completo, mesmo endereço")
  says({ ...FULL, address: undefined, usualAddress: true })
  await step(id)
  expect(await launch(id)).toMatchObject({ customerName: "Ana Paula", address: "Rua Sete de Setembro, 115", neighborhood: "Centro", lat: -21.05, addressNeedsCheck: false })
})

// --- segundo plano, painel e limpeza

test("a consulta do painel ou da placa retoma conversa parada", async () => {
  const id = await receive("pedido completo")
  says(FULL)
  await catchUp(Date.now() + QUIET_MS + 1_000)
  expect(ai).not.toHaveBeenCalled()
  await catchUp(Date.now() + QUIET_MS + 20_000)
  expect((await conversation(id)).state).toBe("READY")
})

test("rotas do painel: exigem login, lançam e recusam tela velha", async () => {
  signOut()
  const id = await receive("pedido completo")
  const params = { params: { id: String(id) } }
  const post = (body: object) => act(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }), params)
  expect([(await detail(new Request("http://localhost/x"), params)).status, (await post({ action: "launch" })).status]).toEqual([401, 401])

  await signIn()
  says(FULL)
  await step(id)
  expect((await (await queue(new Request("http://localhost/x"))).json()).conversationsWaiting).toBe(1)
  const { conversation: c } = await (await detail(new Request("http://localhost/x"), params)).json()
  const old = await post({ action: "launch", seen: c.seen - 1, seq: c.seq })
  expect([old.status, (await old.json()).error]).toEqual([409, "Chegou mensagem nova. Confira antes de lançar"])
  expect((await post({ action: "launch" })).status).toBe(400)
  const ok = await post({ action: "launch", seen: c.seen, seq: c.seq })
  expect([ok.status, (await ok.json()).order.number]).toEqual([201, 1])
  expect((await listConversations(new Date())).conversations[0]).toMatchObject({ state: "DONE", orderNumber: 1 })
})

test("cliente só confirma com as respostas ligadas; desligado, a aba nem aparece", async () => {
  await signIn()
  const put = (b: object) => settingsRoute(new Request("http://localhost/x", { method: "PUT", body: JSON.stringify(b) }))
  expect((await (await put({ replies: false, clientConfirms: true })).json()).settings).toMatchObject({ replies: false, clientConfirms: false })
  expect(await saveSettings({ replies: true, clientConfirms: true })).toMatchObject({ replies: true, clientConfirms: true })
  vi.stubEnv("WHATSAPP_APP_SECRET", "")
  expect((await (await queue(new Request("http://localhost/x"))).json()).conversationsWaiting).toBeNull()
})

test("conversa com mais de 30 dias é apagada", async () => {
  const id = await receive("oi")
  const old = new Date(Date.now() - 31 * 24 * 60 * 60_000)
  await prisma.waMessage.updateMany({ where: { conversationId: id }, data: { at: old } })
  await prisma.waConversation.update({ where: { id }, data: { lastMessageAt: old } })
  await purgeOld(new Date())
  expect([await prisma.waConversation.count(), await prisma.waMessage.count()]).toEqual([0, 0])
})

test("o log não leva texto nem telefone", async () => {
  await settings({ waReplies: true })
  const id = await receive("segredo do cliente")
  says(FULL)
  await step(id)
  ai.mockRejectedValue(new Error("Invalid value: segredo do cliente 5517999990000"))
  await receive("outra coisa")
  await step(id)
  const logged = JSON.stringify([vi.mocked(console.info).mock.calls, vi.mocked(console.error).mock.calls])
  expect(logged).toMatch(/whatsapp-read/)
  expect(logged).toMatch(/whatsapp-step/)
  expect(logged).not.toMatch(/segredo|99999|Setembro/)
})
