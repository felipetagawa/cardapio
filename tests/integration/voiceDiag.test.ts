import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { GET, POST } from "@/app/api/admin/voice-order/diag/route"
import { resetVoiceSlots } from "@/lib/voice/rateLimit"
import prisma from "@/lib/prisma"

const understandOrder = vi.fn()
const pingGemini = vi.fn()
vi.mock("@/lib/voice/gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/voice/gemini")>()),
  understandOrder: (...args: unknown[]) => understandOrder(...args),
  pingGemini: (...args: unknown[]) => pingGemini(...args),
}))
const { VoiceUpstreamError } = await import("@/lib/voice/gemini")

const TOKEN = "token-de-teste-diag"
function audio(token?: string) {
  const form = new FormData()
  form.append("audio", new File([new Uint8Array(3000)], "a.m4a", { type: "audio/mp4" }))
  return new Request("http://localhost/x", { method: "POST", body: form, headers: token ? { "x-diag-token": token } : {} })
}
const get = (token?: string) => new Request("http://localhost/x", { headers: token ? { "x-diag-token": token } : {} })

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "chave-falsa")
  vi.stubEnv("VOICE_DIAG_TOKEN", TOKEN)
  resetVoiceSlots()
  understandOrder.mockReset()
  pingGemini.mockReset()
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.unstubAllEnvs())

test("sem VOICE_DIAG_TOKEN a rota não existe, mesmo com cabeçalho", async () => {
  vi.stubEnv("VOICE_DIAG_TOKEN", "")
  expect((await GET(get(TOKEN))).status).toBe(404)
  expect((await POST(audio(TOKEN))).status).toBe(404)
})

test("token errado ou ausente: 404, sem chamar o Gemini", async () => {
  expect((await GET(get("errado"))).status).toBe(404)
  expect((await POST(audio())).status).toBe(404)
  expect(pingGemini).not.toHaveBeenCalled()
  expect(understandOrder).not.toHaveBeenCalled()
})

test("GET: teste da chave devolve ok, modelo e tempo; falha do Google vem no error", async () => {
  pingGemini.mockResolvedValueOnce({ ok: true, model: "gemini-3.5-flash-lite", latencyMs: 420 })
  const ok = await GET(get(TOKEN))
  expect([ok.status, await ok.json()]).toEqual([200, { ok: true, model: "gemini-3.5-flash-lite", latencyMs: 420 }])
  pingGemini.mockResolvedValueOnce({ ok: false, model: "gemini-3.5-flash-lite", latencyMs: 300, error: "Gemini 429: prepayment credits are depleted" })
  const bad = await GET(get(TOKEN))
  expect([bad.status, (await bad.json()).error]).toEqual([502, "Gemini 429: prepayment credits are depleted"])
})

test("POST: o caminho inteiro, com o resultado conferido e o uso de tokens", async () => {
  const pizza = await prisma.product.findFirstOrThrow({ where: { name: "Pizza" } })
  understandOrder.mockResolvedValue({
    raw: { transcript: "uma pizza", items: [{ productId: pizza.id, quantity: 1, extraIds: [], removals: [], heard: "uma pizza" }], unknown: [], pickup: true, paymentMethod: "PIX", paid: true },
    usage: { promptTokens: 1000, outputTokens: 50, totalTokens: 1050 },
  })
  const res = await POST(audio(TOKEN))
  const body = await res.json()
  expect(res.status).toBe(200)
  expect(body.result.items[0]).toMatchObject({ name: "Pizza", quantity: 1 })
  expect(body.usage.totalTokens).toBe(1050)
})

test("POST: sem crédito no Google vira 'billing' com a mensagem do Google em detail", async () => {
  understandOrder.mockRejectedValue(new VoiceUpstreamError("busy", "Gemini 429: Your prepayment credits are depleted"))
  const res = await POST(audio(TOKEN))
  expect([res.status, await res.json()]).toEqual([402, { code: "billing", error: "Voz sem crédito no Google (cobrança do AI Studio). Preencha à mão.", detail: "Gemini 429: Your prepayment credits are depleted" }])
})
