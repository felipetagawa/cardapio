import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { AWAKE_EVERY_MS, keepShortcutAwake } from "@/lib/shortcut/awake"

const fetch = vi.fn()
const SITE = "https://loja.test"
// O módulo lembra do último toque: cada teste começa bem depois do anterior.
let now = 1_000_000_000_000

beforeEach(() => {
  now += 60 * 60_000
  fetch.mockReset().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal("fetch", fetch)
  vi.stubEnv("NODE_ENV", "production")
  vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test("toca na rota do print, sem cache", async () => {
  await keepShortcutAwake(SITE, now)
  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, init] = fetch.mock.calls[0]
  expect(url).toBe("https://loja.test/api/atalho/print")
  expect(init.cache).toBe("no-store")
})

test("o painel consulta a toda hora, mas o toque só repete depois do intervalo", async () => {
  await keepShortcutAwake(SITE, now)
  await keepShortcutAwake(SITE, now + AWAKE_EVERY_MS - 1)
  expect(fetch).toHaveBeenCalledTimes(1)
  await keepShortcutAwake(SITE, now + AWAKE_EVERY_MS)
  expect(fetch).toHaveBeenCalledTimes(2)
})

test("no computador e nos testes não toca em nada", async () => {
  vi.stubEnv("NODE_ENV", "development")
  await keepShortcutAwake(SITE, now)
  expect(fetch).not.toHaveBeenCalled()
})

test("toque que falha não derruba a consulta do painel", async () => {
  fetch.mockRejectedValue(new Error("sem rede"))
  await expect(keepShortcutAwake(SITE, now)).resolves.toBeUndefined()
})

// Medido no site em 25/12/2026: com 2 minutos parada a rota ainda estava acordada, com 3 não mais.
test("o intervalo tem folga sobre o tempo que a rota aguenta parada", () => {
  expect(AWAKE_EVERY_MS).toBeLessThan(2 * 60_000)
})
