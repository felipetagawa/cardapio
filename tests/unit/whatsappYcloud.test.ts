import { createHmac } from "node:crypto"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { sendText, whatsappEnabled } from "@/lib/whatsapp/provider"
import { nextStep, QUIET_MS } from "@/lib/whatsapp/step"
import type { ChatMessage } from "@/lib/whatsapp/messages"
import { parseYcloud, validYcloudSignature } from "@/lib/whatsapp/ycloud"

beforeEach(() => vi.stubEnv("YCLOUD_WEBHOOK_SECRET", "whsec_teste"))
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const sign = (body: string, t = "1766500000", secret = "whsec_teste") => `t=${t},s=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`

test("assinatura vale para a hora e o corpo exatos", () => {
  const body = '{"a":"ção"}'
  expect(validYcloudSignature(Buffer.from(body), sign(body))).toBe(true)
  expect(validYcloudSignature(Buffer.from('{"a": "ção"}'), sign(body))).toBe(false)
  expect(validYcloudSignature(Buffer.from(body), sign(body).replace("t=1766500000", "t=1766500001"))).toBe(false)
  expect(validYcloudSignature(Buffer.from(body), sign(body, "1766500000", "outro"))).toBe(false)
  for (const bad of [null, "", "t=1", "s=abc", "t=,s=", "lixo"]) expect(validYcloudSignature(Buffer.from(body), bad)).toBe(false)
  vi.stubEnv("YCLOUD_WEBHOOK_SECRET", "")
  expect(validYcloudSignature(Buffer.from(body), sign(body, "1766500000", ""))).toBe(false)
})

const inbound = (over: object = {}) => ({
  id: "evt_1", type: "whatsapp.inbound_message.received", apiVersion: "v2", createTime: "2026-12-24T22:00:01.000Z",
  whatsappInboundMessage: {
    id: "63f8", wamid: "wamid.1", wabaId: "W", from: "+551799990000", fromUserId: "BR.abc", customerProfile: { name: "Ana" }, to: "+5517900000000",
    sendTime: "2026-12-24T22:00:00.000Z", type: "text", text: { body: " 2 de carne " }, ...over,
  },
})
const echo = (over: object = {}) => ({
  id: "evt_2", type: "whatsapp.smb.message.echoes",
  whatsappMessage: { id: "M", wamid: "wamid.2", from: "+5517900000000", to: "+551799990000", type: "text", text: { body: "anotado" }, status: "sent", sendTime: "2026-12-24T22:01:00.000Z", ...over },
})

test("mensagem do cliente sai igual à que vem direto da Meta", () => {
  expect(parseYcloud(inbound())).toEqual({
    from: "client",
    message: { contact: "551799990000", phone: "5517999990000", name: "Ana", waId: "wamid.1", text: "2 de carne", media: null, sentAt: new Date("2026-12-24T22:00:00.000Z"), reactionTo: null },
  })
  expect(parseYcloud(inbound({ from: "551799990000" }))?.message.contact).toBe("551799990000")
  expect(parseYcloud(inbound({ from: undefined }))?.message).toMatchObject({ contact: "BR.abc", phone: null, name: "Ana" })
  expect(parseYcloud(inbound({ sendTime: undefined }))?.message.sentAt).toBeNull()
})

test("áudio, foto com legenda e reação do cliente", () => {
  expect(parseYcloud(inbound({ type: "audio", audio: { link: "x" } }))?.message).toMatchObject({ media: "áudio", text: "" })
  expect(parseYcloud(inbound({ type: "image", image: { caption: "comprovante" } }))?.message).toMatchObject({ media: "foto", text: "comprovante" })
  expect(parseYcloud(inbound({ type: "reaction", reaction: { message_id: "wamid.9", emoji: "👍" } }))?.message).toMatchObject({ text: "👍", reactionTo: "wamid.9" })
  expect(parseYcloud(inbound({ type: "unsupported" }))?.message.media).toBe("mensagem que o sistema não lê")
})

test("o que a loja escreve no celular fica com o cliente certo", () => {
  expect(parseYcloud(echo())).toMatchObject({ from: "shop", message: { contact: "551799990000", phone: "5517999990000", name: null, waId: "wamid.2", text: "anotado" } })
})

test("avisos que não são mensagem", () => {
  for (const body of [null, [], {}, { type: "whatsapp.smb.history" }, { type: "whatsapp.message.updated", whatsappMessage: {} }, inbound({ wamid: undefined }), inbound({ type: "system" }), inbound({ type: "request_welcome" }), echo({ type: "reaction", reaction: { emoji: "👍" } })]) {
    expect(parseYcloud(body)).toBeNull()
  }
})

test("só com o YCloud ligado, o painel mostra Conversas, e nada sai pelo número de teste", async () => {
  for (const k of ["WHATSAPP_VERIFY_TOKEN", "WHATSAPP_APP_SECRET"]) vi.stubEnv(k, "")
  vi.stubEnv("WHATSAPP_TOKEN", "t")
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "111")
  const fetch = vi.fn()
  vi.stubGlobal("fetch", fetch)
  expect(whatsappEnabled()).toBe(true)
  expect(await sendText({ contact: "551799990000", phone: "5517999990000" }, "oi")).toEqual({ ok: false, reason: "O sistema ainda não responde pelo número da loja." })
  expect(fetch).not.toHaveBeenCalled()
})

const client = (text: string, at = 0, media = false): ChatMessage => ({ from: "client", text, at, ...(media ? { media } : {}) })
const shop = (text: string, at = 0, media = false): ChatMessage => ({ from: "shop", text, at, ...(media ? { media } : {}) })

test("a loja conversando não para a leitura, e o 'anotado' dela não lança sozinho", () => {
  const read = { kind: "read", shopConfirmed: false }
  expect(nextStep([client("2 de pizza"), shop("qual o endereço?")], QUIET_MS, "watch")).toEqual(read)
  expect(nextStep([client("2 de pizza"), shop("anotado")], QUIET_MS, "watch")).toEqual(read)
  expect(nextStep([client("2 de pizza"), shop("[foto]", 0, true)], QUIET_MS, "watch")).toEqual(read)
  expect(nextStep([client("2 de pizza"), shop("qual o endereço?", 5_000)], QUIET_MS, "watch")).toEqual({ kind: "wait", until: 5_000 + QUIET_MS })
  expect(nextStep([client("[áudio]", 0, true), shop("ok")], QUIET_MS, "watch")).toMatchObject({ kind: "handoff" })
  expect(nextStep([shop("seu pedido saiu"), client("obrigado")], QUIET_MS, "watch")).toEqual({ kind: "idle" })
  // Com o sistema respondendo, continua valendo: a loja escreveu, o sistema sai.
  expect(nextStep([client("2 de pizza"), shop("qual o endereço?")], QUIET_MS, "shop")).toEqual({ kind: "paused" })
})
