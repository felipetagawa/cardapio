import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { GET, maxDuration, POST } from "@/app/api/atalho/print/route"
import { revokeDevice } from "@/lib/auth/devices"
import prisma from "@/lib/prisma"
import { createShortcutKey, revokeShortcutKey } from "@/lib/shortcut/keys"
import { NOTICE } from "@/lib/shortcut/notice"
import { MAX_PRINT_BYTES } from "@/lib/voice/pipeline"
import { resetVoiceSlots, VOICE_LIMIT } from "@/lib/voice/rateLimit"
import { resetDevices, resetOrders } from "./db"

const receiveSnap = vi.fn()
vi.mock("@/lib/shortcut/process", () => ({ receiveSnap: (...args: unknown[]) => receiveSnap(...args) }))
const waitUntil = vi.fn()
vi.mock("@vercel/functions", () => ({ waitUntil: (work: Promise<unknown>) => waitUntil(work) }))
const RESULT = "✅ Nº 1 · Maria. Imprimindo."

let key: string
let deviceId: string

function request(files: { type: string; size: number }[], authorization: string | null = `Bearer ${key}`) {
  const form = new FormData()
  files.forEach((f, i) => form.append("images", new File([new Uint8Array(f.size)], `print${i}.jpg`, { type: f.type })))
  return new Request("http://localhost/api/atalho/print", { method: "POST", body: form, headers: authorization ? { authorization } : {} })
}
const jpg = (size = 200_000) => ({ type: "image/jpeg", size })
const answer = async (req: Request) => {
  const res = await POST(req)
  expect(res.status).toBe(200)
  expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8")
  expect(res.headers.get("cache-control")).toBe("no-store")
  return res.text()
}

beforeEach(async () => {
  await resetDevices()
  await resetOrders()
  resetVoiceSlots()
  vi.stubEnv("GEMINI_API_KEY", "teste")
  receiveSnap.mockReset().mockResolvedValue({ notice: NOTICE.waiting, reading: Promise.resolve(RESULT) })
  waitUntil.mockReset()
  vi.spyOn(console, "error").mockImplementation(() => {})
  deviceId = (await prisma.device.create({ data: { name: "Celular do atalho" } })).id
  key = await createShortcutKey(deviceId)
})
afterEach(() => vi.unstubAllEnvs())

test("chave válida: recebe a imagem e o aparelho", async () => {
  expect(await answer(request([jpg(1234)]))).toBe(RESULT)
  const [image, device] = receiveSnap.mock.calls[0]
  expect([image.mimeType, image.data.length, device]).toEqual(["image/jpeg", 1234, deviceId])
  expect(maxDuration).toBe(60)
})

test("responde com o resultado da leitura, que continua viva se o iPhone desistir", async () => {
  expect(await answer(request([jpg()]))).toBe(RESULT)
  expect(waitUntil).toHaveBeenCalledTimes(1)
})

test("leitura que passa de 8 segundos: responde que ainda está lendo, sem parecer que deu certo", async () => {
  receiveSnap.mockResolvedValue({ notice: NOTICE.waiting, reading: new Promise<string>(() => {}) })
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  try {
    let said: string | null = null
    const waiting = answer(request([jpg()])).then((text) => (said = text))
    while (vi.getTimerCount() === 0) await new Promise((resolve) => setImmediate(resolve))
    await vi.advanceTimersByTimeAsync(7_500)
    expect(said).toBeNull()
    await vi.advanceTimersByTimeAsync(600)
    await waiting
    expect(said).toBe(NOTICE.waiting)
    expect(waitUntil).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})

test("print que não precisa ser lido de novo: só o aviso", async () => {
  receiveSnap.mockResolvedValue({ notice: NOTICE.reading, reading: null })
  expect(await answer(request([jpg()]))).toBe(NOTICE.reading)
  expect(waitUntil).not.toHaveBeenCalled()
})

test("sem chave, chave inventada, desligada ou de aparelho removido: nem lê o corpo", async () => {
  const bad = [null, "Bearer inventada"]
  for (const authorization of bad) {
    const req = request([jpg()], authorization)
    expect(await answer(req)).toBe(NOTICE.failed)
    expect(req.bodyUsed).toBe(false)
  }
  await revokeShortcutKey(deviceId)
  expect(await answer(request([jpg()]))).toBe(NOTICE.failed)
  key = await createShortcutKey(deviceId)
  await revokeDevice(deviceId)
  expect(await answer(request([jpg()]))).toBe(NOTICE.failed)
  expect(receiveSnap).not.toHaveBeenCalled()
})

test("arquivo que não serve: não chega na leitura", async () => {
  const bad = [[{ type: "application/pdf", size: 1000 }], [], [jpg(), jpg()], [jpg(0)], [jpg(MAX_PRINT_BYTES + 1)]]
  for (const files of bad) expect(await answer(request(files))).toBe(NOTICE.failed)
  const notForm = new Request("http://localhost/api/atalho/print", { method: "POST", body: "oi", headers: { authorization: `Bearer ${key}` } })
  expect(await answer(notForm)).toBe(NOTICE.failed)
  expect(receiveSnap).not.toHaveBeenCalled()
})

// "Pedir Corpo: Arquivo" no app Atalhos: a imagem é o corpo inteiro, sem formulário nem nome de campo.
const JPEG = [0xff, 0xd8, 0xff, 0xe0]
const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0))
function raw(start: number[], type: string | null, size = 2000) {
  const body = new Uint8Array(size)
  body.set(start.slice(0, size))
  return new Request("http://localhost/api/atalho/print", { method: "POST", body, headers: { authorization: `Bearer ${key}`, ...(type ? { "content-type": type } : {}) } })
}

test("imagem direto no corpo: vale o que o arquivo é, não o tipo que o iPhone diz", async () => {
  const cases: [number[], string | null, string][] = [
    [JPEG, "image/jpeg", "image/jpeg"],
    [JPEG, "application/octet-stream", "image/jpeg"],
    [JPEG, null, "image/jpeg"],
    [[0x89, ...ascii("PNG\r\n")], "image/jpeg", "image/png"],
    [[...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")], null, "image/webp"],
    [[0, 0, 0, 24, ...ascii("ftypheic")], null, "image/heic"],
  ]
  for (const [start, type, mimeType] of cases) {
    receiveSnap.mockClear()
    expect(await answer(raw(start, type))).toBe(RESULT)
    const [image, device] = receiveSnap.mock.calls[0]
    expect([image.mimeType, image.data.length, device]).toEqual([mimeType, 2000, deviceId])
  }
})

test("corpo direto que não é imagem, vazio ou grande demais: não chega na leitura", async () => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  const bad = [raw(ascii("%PDF-1.7"), "image/jpeg"), raw([], "image/jpeg"), raw([], null, 0), raw(JPEG, "image/jpeg", MAX_PRINT_BYTES + 1)]
  for (const req of bad) expect(await answer(req)).toBe(NOTICE.failed)
  expect(receiveSnap).not.toHaveBeenCalled()
})

test("formulário com outro nome de campo também vale", async () => {
  const form = new FormData()
  form.append("Imagem", new File([new Uint8Array(50)], "print.jpg", { type: "image/jpeg" }))
  const req = new Request("http://localhost/api/atalho/print", { method: "POST", body: form, headers: { authorization: `Bearer ${key}` } })
  expect(await answer(req)).toBe(RESULT)
})

test("a 31ª em 10 minutos espera", async () => {
  for (let i = 0; i < VOICE_LIMIT; i++) expect(await answer(request([jpg(10)]))).toBe(RESULT)
  expect(await answer(request([jpg(10)]))).toBe(NOTICE.limited)
  expect(receiveSnap).toHaveBeenCalledTimes(VOICE_LIMIT)
})

test("erro inesperado ainda responde em texto", async () => {
  receiveSnap.mockRejectedValue(new Error("caiu"))
  expect(await answer(request([jpg()]))).toBe(NOTICE.failed)
})

test("o toque que mantém a rota acordada: abre o banco, sem chave e sem mexer em nada", async () => {
  const query = vi.spyOn(prisma, "$queryRaw")
  const res = await GET()
  expect([res.status, await res.text(), res.headers.get("cache-control")]).toEqual([204, "", "no-store"])
  expect(query).toHaveBeenCalledTimes(1)
  expect(receiveSnap).not.toHaveBeenCalled()
})
