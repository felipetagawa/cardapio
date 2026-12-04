import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { POST } from "@/app/api/admin/voice-order/route"
import { resetVoiceSlots } from "@/lib/voice/rateLimit"
import { VoiceOutputError } from "@/lib/voice/validate"
import prisma from "@/lib/prisma"
import { signIn, signOut } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))
const understandOrder = vi.fn()
vi.mock("@/lib/voice/gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/voice/gemini")>()),
  understandOrder: (...args: unknown[]) => understandOrder(...args),
}))
const { VoiceUpstreamError } = await import("@/lib/voice/gemini")

const usage = { promptTokens: 900, outputTokens: 120, totalTokens: 1020 }
function audioRequest(type = "audio/mp4", size = 2000) {
  const form = new FormData()
  form.append("audio", new File([new Uint8Array(size)], "pedido.m4a", { type }))
  return new Request("http://localhost/api/admin/voice-order", { method: "POST", body: form })
}

beforeEach(async () => {
  vi.stubEnv("GEMINI_API_KEY", "teste")
  resetVoiceSlots()
  understandOrder.mockReset()
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  await signIn("Celular da voz")
})
afterEach(() => vi.unstubAllEnvs())

test("sem sessão: 401", async () => {
  signOut()
  expect((await POST(audioRequest())).status).toBe(401)
})

test("sem a chave: 503 'disabled' e o Gemini nem é chamado", async () => {
  vi.stubEnv("GEMINI_API_KEY", "")
  const res = await POST(audioRequest())
  expect([res.status, (await res.json()).code]).toEqual([503, "disabled"])
  expect(understandOrder).not.toHaveBeenCalled()
})

test("arquivo que não é áudio, áudio grande e sem áudio", async () => {
  expect((await POST(audioRequest("image/png"))).status).toBe(415)
  expect((await POST(audioRequest("audio/mp4", 2 * 1024 * 1024 + 1))).status).toBe(413)
  expect((await POST(new Request("http://localhost/x", { method: "POST", body: new FormData() }))).status).toBe(400)
})

test("devolve o pedido conferido contra o cardápio de verdade", async () => {
  const pizza = await prisma.product.findFirstOrThrow({ where: { name: "Pizza" } })
  understandOrder.mockResolvedValue({
    raw: {
      transcript: "duas pizza sem tomate e um pastel de camarão, retira no balcão, pix",
      items: [{ productId: pizza.id, quantity: 2, extraIds: [], removals: ["Tomate"], heard: "duas pizza sem tomate" }],
      unknown: [{ heard: "pastel de camarão", quantity: 1, reason: "não existe" }],
      pickup: true, paymentMethod: "PIX", paid: false,
    },
    usage,
  })
  const res = await POST(audioRequest("audio/webm;codecs=opus"))
  expect(res.status).toBe(200)
  const { result } = await res.json()
  expect(result.items).toEqual([{ productId: pizza.id, name: "Pizza", quantity: 2, extraIds: [], removals: ["Tomate"], heard: "duas pizza sem tomate" }])
  expect(result.problems[0]).toMatchObject({ kind: "unknownItem", heard: "pastel de camarão" })
  expect(understandOrder.mock.calls[0][1]).toBe("audio/webm")
  expect(console.info).toHaveBeenCalledWith("voice-order", expect.objectContaining({ totalTokens: 1020 }))
})

test("silêncio: 422", async () => {
  understandOrder.mockResolvedValue({ raw: { transcript: "", items: [], unknown: [], pickup: false, paymentMethod: "NENHUM", paid: false }, usage })
  expect((await POST(audioRequest())).status).toBe(422)
})

test("Gemini demorou, ocupado, falhou ou devolveu lixo", async () => {
  understandOrder.mockRejectedValueOnce(new VoiceUpstreamError("timeout", "x"))
  expect((await POST(audioRequest())).status).toBe(504)
  understandOrder.mockRejectedValueOnce(new VoiceUpstreamError("busy", "x"))
  expect((await POST(audioRequest())).status).toBe(503)
  understandOrder.mockRejectedValueOnce(new VoiceUpstreamError("failed", "x"))
  expect((await POST(audioRequest())).status).toBe(502)
  understandOrder.mockRejectedValueOnce(new VoiceOutputError("x"))
  const bad = await POST(audioRequest())
  expect([bad.status, (await bad.json()).code]).toEqual([502, "bad_output"])
})

test("limite por aparelho: a 31ª em 10 min recebe 429", async () => {
  understandOrder.mockResolvedValue({ raw: { transcript: "oi", items: [], unknown: [], pickup: true, paymentMethod: "PIX", paid: true }, usage })
  for (let i = 0; i < 30; i++) expect((await POST(audioRequest())).status).toBe(200)
  const res = await POST(audioRequest())
  expect([res.status, (await res.json()).code]).toEqual([429, "rate_limited"])
})

test("mode=item (Falar o sabor): prompt de um sabor e só itens na resposta", async () => {
  const calabresa = await prisma.product.findFirstOrThrow({ where: { name: { contains: "Calabresa" } } })
  understandOrder.mockResolvedValue({
    raw: {
      transcript: "calabresa",
      items: [{ productId: calabresa.id, quantity: 1, extraIds: [], removals: [], heard: "calabresa" }],
      unknown: [],
      pickup: false, paymentMethod: "NENHUM", paid: false,
    },
    usage,
  })
  const req = audioRequest()
  const form = await req.formData()
  form.append("mode", "item")
  const res = await POST(new Request("http://localhost/api/admin/voice-order", { method: "POST", body: form }))
  expect(res.status).toBe(200)
  const { result } = await res.json()
  expect(result.items[0]).toMatchObject({ productId: calabresa.id })
  expect(result.problems).toEqual([])
  expect(understandOrder.mock.calls[0][4]).toBe("item")
  // Sem o campo, continua o pedido inteiro.
  await POST(audioRequest())
  expect(understandOrder.mock.calls[1][4]).toBe("order")
})
