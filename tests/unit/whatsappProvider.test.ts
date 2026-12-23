import { createHmac } from "node:crypto"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { brazilPhone, parseWebhook, sendError, sendText, validSignature, webhookChallenge, whatsappEnabled } from "@/lib/whatsapp/provider"

beforeEach(() => {
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "senha-combinada")
  vi.stubEnv("WHATSAPP_APP_SECRET", "segredo")
  vi.stubEnv("WHATSAPP_TOKEN", "token")
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "111")
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const webhook = (value: object, field = "messages") => ({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field, value: { metadata: { phone_number_id: "111" }, ...value } }] }] })
const contact = { profile: { name: "Ana" }, wa_id: "551799990000", user_id: "BR.abc" }
const message = (over: object = {}) => ({ from: "551799990000", from_user_id: "BR.abc", id: "wamid.1", timestamp: "1766500000", type: "text", text: { body: " 2 de carne " }, ...over })
const parsed = (m: object) => parseWebhook(webhook({ contacts: [contact], messages: [m] })).messages[0]

test("desligado sem os segredos", () => {
  expect(whatsappEnabled()).toBe(true)
  vi.stubEnv("WHATSAPP_APP_SECRET", "")
  expect(whatsappEnabled()).toBe(false)
  expect(validSignature(Buffer.from("{}"), `sha256=${createHmac("sha256", "").update("{}").digest("hex")}`)).toBe(false)
})

test("a Meta só cadastra o endereço com a senha combinada", () => {
  const params = (token: string) => new URLSearchParams({ "hub.mode": "subscribe", "hub.verify_token": token, "hub.challenge": "42" })
  expect(webhookChallenge(params("senha-combinada"))).toBe("42")
  expect(webhookChallenge(params("outra"))).toBeNull()
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "")
  expect(webhookChallenge(params(""))).toBeNull()
})

test("assinatura vale para o corpo exato", () => {
  const body = Buffer.from('{"a":"ção"}')
  const good = `sha256=${createHmac("sha256", "segredo").update(body).digest("hex")}`
  expect(validSignature(body, good)).toBe(true)
  expect(validSignature(Buffer.from('{"a": "ção"}'), good)).toBe(false)
  expect(validSignature(body, null)).toBe(false)
  expect(validSignature(body, "sha256=")).toBe(false)
})

test("celular sem o 9 ganha o 9; fixo e id de pessoa ficam como estão", () => {
  expect(brazilPhone("551799990000")).toBe("5517999990000")
  expect(brazilPhone("5517999990000")).toBe("5517999990000")
  expect(brazilPhone("551732450000")).toBe("551732450000")
  expect(brazilPhone("BR.abc123")).toBeNull()
})

test("texto: quem mandou, nome do perfil e hora", () => {
  expect(parsed(message())).toEqual({
    contact: "551799990000", phone: "5517999990000", name: "Ana", waId: "wamid.1", text: "2 de carne", media: null, sentAt: new Date(1766500000_000), reactionTo: null,
  })
})

test("sem número (só o id da pessoa) ainda é uma conversa", () => {
  expect(parsed(message({ from: undefined }))).toMatchObject({ contact: "BR.abc", phone: null, name: "Ana" })
})

test("áudio, foto com legenda, figurinha, botão, reação e tipo desconhecido", () => {
  expect(parsed(message({ type: "audio", audio: { id: "9" } }))).toMatchObject({ text: "", media: "áudio" })
  expect(parsed(message({ type: "image", image: { id: "9", caption: "comprovante" } }))).toMatchObject({ text: "comprovante", media: "foto" })
  expect(parsed(message({ type: "sticker", sticker: {} }))).toMatchObject({ text: "", media: "figurinha" })
  expect(parsed(message({ type: "button", button: { text: "Sim" } }))).toMatchObject({ text: "Sim", media: null })
  expect(parsed(message({ type: "reaction", reaction: { message_id: "wamid.0", emoji: "👍" } }))).toMatchObject({ text: "👍", reactionTo: "wamid.0" })
  expect(parsed(message({ type: "coisa_nova" }))).toMatchObject({ media: "mensagem que o sistema não lê" })
})

test("ignora grupo, aviso do sistema, outro número, outro assunto e lixo", () => {
  expect(parsed(message({ group_id: "g" }))).toBeUndefined()
  expect(parsed(message({ type: "system", system: { body: "trocou de número" } }))).toBeUndefined()
  expect(parseWebhook(webhook({ metadata: { phone_number_id: "222" }, messages: [message()] })).messages).toEqual([])
  expect(parseWebhook(webhook({ messages: [message()] }, "account_update")).messages).toEqual([])
  for (const junk of [null, "x", [], { entry: "x" }, { entry: [{ changes: [null] }] }]) expect(parseWebhook(junk)).toEqual({ messages: [], failures: [] })
})

test("resposta que não foi entregue traz o motivo", () => {
  const value = { statuses: [{ id: "wamid.9", status: "failed", errors: [{ code: 131042 }] }, { id: "wamid.8", status: "delivered" }] }
  expect(parseWebhook(webhook(value)).failures).toEqual([{ waId: "wamid.9", reason: sendError(131042) }])
})

const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status })

test("manda para o número como o WhatsApp mandou", async () => {
  const fetch = vi.fn().mockResolvedValue(reply(200, { messages: [{ id: "wamid.S" }] }))
  vi.stubGlobal("fetch", fetch)
  expect(await sendText({ contact: "551799990000", phone: "5517999990000" }, "oi")).toEqual({ ok: true, waId: "wamid.S" })
  const [url, init] = fetch.mock.calls[0]
  expect(url).toMatch(/\/111\/messages$/)
  expect(JSON.parse(init.body)).toMatchObject({ to: "551799990000", type: "text", text: { body: "oi" } })
})

test("lista de teste com o 9: tenta de novo com ele", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(reply(400, { error: { code: 131030 } })).mockResolvedValueOnce(reply(200, { messages: [{ id: "x" }] }))
  vi.stubGlobal("fetch", fetch)
  expect((await sendText({ contact: "551799990000", phone: "5517999990000" }, "oi")).ok).toBe(true)
  expect(JSON.parse(fetch.mock.calls[1][1].body).to).toBe("5517999990000")
})

test("quem não tem número recebe pelo id; falhas viram um motivo", async () => {
  const fetch = vi.fn().mockResolvedValue(reply(401, { error: { code: 190 } }))
  vi.stubGlobal("fetch", fetch)
  expect(await sendText({ contact: "BR.abc", phone: null }, "oi")).toEqual({ ok: false, reason: sendError(190) })
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ recipient: "BR.abc" })
  fetch.mockRejectedValue(new TypeError("rede"))
  expect(await sendText({ contact: "1", phone: null }, "oi")).toEqual({ ok: false, reason: "O WhatsApp não respondeu." })
  vi.stubEnv("WHATSAPP_TOKEN", "")
  expect(await sendText({ contact: "1", phone: null }, "oi")).toMatchObject({ ok: false })
})
