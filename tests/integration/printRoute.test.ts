import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { POST } from "@/app/api/admin/print-order/route"
import { POST as voicePOST } from "@/app/api/admin/voice-order/route"
import { resetVoiceSlots, VOICE_LIMIT } from "@/lib/voice/rateLimit"
import prisma from "@/lib/prisma"
import { signIn, signOut } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))
const understandMedia = vi.fn()
const understandOrder = vi.fn()
vi.mock("@/lib/voice/gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/voice/gemini")>()),
  understandMedia: (...args: unknown[]) => understandMedia(...args),
  understandOrder: (...args: unknown[]) => understandOrder(...args),
}))

const usage = { promptTokens: 1500, outputTokens: 150, totalTokens: 1650 }
function printRequest(files: { type: string; size: number }[]) {
  const form = new FormData()
  files.forEach((f, i) => form.append("images", new File([new Uint8Array(f.size)], `print${i}.jpg`, { type: f.type })))
  return new Request("http://localhost/api/admin/print-order", { method: "POST", body: form })
}
const jpg = (size = 200_000) => ({ type: "image/jpeg", size })

beforeEach(async () => {
  vi.stubEnv("GEMINI_API_KEY", "teste")
  resetVoiceSlots()
  understandMedia.mockReset()
  understandOrder.mockReset()
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  await signIn("Celular do print")
})
afterEach(() => vi.unstubAllEnvs())

test("sem sessão: 401", async () => {
  signOut()
  expect((await POST(printRequest([jpg()]))).status).toBe(401)
})

test("1 a 3 imagens vão juntas para o Gemini com o prompt de print; resposta conferida como a da voz", async () => {
  const pizza = await prisma.product.findFirstOrThrow({ where: { name: "Pizza" } })
  understandMedia.mockResolvedValue({
    raw: {
      transcript: "Boa noite! Quero 2 pizza. Rua Marchese Celeste Manfre 115. Pix",
      items: [{ productId: pizza.id, quantity: 2, extraIds: [], removals: [], heard: "2 pizza" }],
      unknown: [],
      pickup: false,
      address: { street: "Rua Marchese Celeste Manfre", number: "115" },
      paymentMethod: "PIX",
      paid: false,
      customerName: "Maria",
    },
    usage,
  })
  const res = await POST(printRequest([jpg(), { type: "image/png", size: 100_000 }, { type: "image/webp", size: 50_000 }]))
  expect(res.status).toBe(200)
  const { result } = await res.json()
  expect(result.items[0]).toMatchObject({ productId: pizza.id, quantity: 2 })
  expect(result.address).toMatchObject({ street: "Rua Marchese Celeste Manfre", number: "115", streetCheck: "ok" })
  const [media, , , mode] = understandMedia.mock.calls[0]
  expect(media.map((m: { mimeType: string }) => m.mimeType)).toEqual(["image/jpeg", "image/png", "image/webp"])
  expect(mode).toBe("print")
  // Tempo de cada etapa no log, sem dado pessoal.
  const [tag, log] = (console.info as unknown as { mock: { calls: [string, Record<string, unknown>][] } }).mock.calls[0]
  expect(tag).toBe("voice-order")
  expect(log).toMatchObject({ mode: "print", files: 3, model: expect.any(String) })
  for (const k of ["readMs", "geminiMs", "checkMs", "totalMs"]) expect(typeof log[k]).toBe("number")
  expect(JSON.stringify(log)).not.toMatch(/Maria|Manfre|pizza/i)
})

test("tipos: só imagem (jpeg, png, webp, heic)", async () => {
  expect((await POST(printRequest([{ type: "application/pdf", size: 1000 }]))).status).toBe(415)
  expect((await POST(printRequest([{ type: "audio/mp4", size: 1000 }]))).status).toBe(415)
  expect(understandMedia).not.toHaveBeenCalled()
})

test("nenhuma, mais de 3 e imagem grande demais são recusadas antes do Gemini", async () => {
  expect((await POST(printRequest([]))).status).toBe(400)
  const many = await POST(printRequest([jpg(), jpg(), jpg(), jpg()]))
  expect([many.status, (await many.json()).code]).toEqual([400, "too_many"])
  const big = await POST(printRequest([{ type: "image/jpeg", size: 3 * 1024 * 1024 + 1 }]))
  expect([big.status, (await big.json()).code]).toEqual([413, "too_big"])
  expect(understandMedia).not.toHaveBeenCalled()
})

test("print sem pedido: 422", async () => {
  understandMedia.mockResolvedValue({ raw: { transcript: "", items: [], unknown: [], pickup: false, paymentMethod: "NENHUM", paid: false }, usage })
  expect((await POST(printRequest([jpg()]))).status).toBe(422)
})

test("limite compartilhado com a voz", async () => {
  understandOrder.mockResolvedValue({ raw: { transcript: "oi", items: [], unknown: [], pickup: true, paymentMethod: "PIX", paid: true }, usage })
  const audio = () => {
    const form = new FormData()
    form.append("audio", new File([new Uint8Array(2000)], "a.m4a", { type: "audio/mp4" }))
    return new Request("http://localhost/api/admin/voice-order", { method: "POST", body: form })
  }
  for (let i = 0; i < VOICE_LIMIT; i++) expect((await voicePOST(audio())).status).toBe(200)
  const res = await POST(printRequest([jpg()]))
  expect([res.status, (await res.json()).code]).toEqual([429, "rate_limited"])
})
