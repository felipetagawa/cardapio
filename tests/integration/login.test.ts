import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { POST } from "@/app/api/login/route"
import { loginDelays } from "@/lib/auth/login"
const req = (password: string) => new Request("http://localhost/api/login", { method: "POST", body: JSON.stringify({ password }) })

// A espera de 1 s depois de senha errada fica curta aqui, para a suíte continuar rápida.
const TEST_DELAY_MS = 60
beforeEach(() => {
  loginDelays.wrongPasswordMs = TEST_DELAY_MS
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test("senha certa cria o cookie", async () => {
  const res = await POST(req("teste123"))
  expect(res.status).toBe(200)
  expect(res.headers.get("set-cookie")).toMatch(/jp_session=.*HttpOnly/i)
})
test("senha errada espera antes de responder", async () => {
  const started = performance.now()
  const res = await POST(req("errada"))
  expect([res.status, (await res.json()).error]).toEqual([401, "Senha incorreta"])
  expect(performance.now() - started).toBeGreaterThanOrEqual(TEST_DELAY_MS - 5)
})
test("a espera de verdade é de 1 segundo", async () => {
  vi.resetModules()
  const fresh = await import("@/lib/auth/login")
  expect(fresh.loginDelays.wrongPasswordMs).toBe(1000)
})
test.each([
  ["SESSION_SECRET", ""],
  ["SESSION_SECRET", "curto"],
  ["ADMIN_PASSWORD", ""],
  ["ADMIN_PASSWORD", "1234567"],
])("%s = %j: login não configurado, com aviso no log", async (name, value) => {
  vi.stubEnv(name, value)
  const log = vi.spyOn(console, "error").mockImplementation(() => {})
  const res = await POST(req("teste123"))
  expect([res.status, (await res.json()).error]).toEqual([500, "Login não configurado"])
  expect(log).toHaveBeenCalledWith(expect.stringContaining("SESSION_SECRET/ADMIN_PASSWORD"))
})
