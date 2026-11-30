import { afterEach, beforeEach, expect, test, vi } from "vitest"
import prisma from "@/lib/prisma"
import { POST } from "@/app/api/login/route"
import { loginDelays } from "@/lib/auth/login"
import { SESSION_COOKIE, parseSessionToken } from "@/lib/auth/session"
import { resetDevices } from "./db"

const req = (body: unknown) => new Request("http://localhost/api/login", { method: "POST", body: JSON.stringify(body) })
const withPassword = (password: string, deviceName = "Celular do Felipe") => POST(req({ password, deviceName }))
const tokenFrom = (res: Response) => res.headers.get("set-cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1]

// A espera de 1 s depois de um erro fica curta aqui, para a suíte continuar rápida.
const TEST_DELAY_MS = 60
beforeEach(async () => {
  loginDelays.wrongPasswordMs = TEST_DELAY_MS
  await resetDevices()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test("sem aparelho liberado, a senha libera este aparelho com o nome dado", async () => {
  const res = await withPassword("teste123", "  Celular do Felipe ")
  expect(res.status).toBe(200)
  expect(res.headers.get("set-cookie")).toMatch(/jp_session=.*Max-Age=31536000.*HttpOnly/i)
  const devices = await prisma.device.findMany()
  expect(devices.map((d) => d.name)).toEqual(["Celular do Felipe"])
  const claims = await parseSessionToken(tokenFrom(res), process.env.SESSION_SECRET!, Date.now())
  expect(claims?.deviceId).toBe(devices[0].id)
})
test("a senha pede um nome para o aparelho", async () => {
  const res = await withPassword("teste123", "   ")
  expect([res.status, (await res.json()).error]).toEqual([400, "Dê um nome para este aparelho"])
  expect(await prisma.device.count()).toBe(0)
})
test("senha errada espera antes de responder", async () => {
  const started = performance.now()
  const res = await withPassword("errada")
  expect([res.status, (await res.json()).error]).toEqual([401, "Senha incorreta"])
  expect(performance.now() - started).toBeGreaterThanOrEqual(TEST_DELAY_MS - 5)
  expect(await prisma.device.count()).toBe(0)
})
test("a espera de verdade é de 1 segundo", async () => {
  vi.resetModules()
  const fresh = await import("@/lib/auth/login")
  expect(fresh.loginDelays.wrongPasswordMs).toBe(1000)
})

test("com um aparelho liberado, a senha não abre mais (nem a certa)", async () => {
  await prisma.device.create({ data: { name: "Celular do Felipe" } })
  const res = await withPassword("teste123", "Celular de um estranho")
  expect(res.status).toBe(403)
  expect((await res.json()).error).toMatch(/Peça um código/)
  expect(res.headers.get("set-cookie")).toBeNull()
  expect(await prisma.device.count()).toBe(1)
})
test("aparelho removido não conta: sem nenhum ativo, a senha volta a abrir", async () => {
  await prisma.device.create({ data: { name: "Perdido", revokedAt: new Date() } })
  expect((await withPassword("teste123")).status).toBe(200)
})
test("com ALLOW_PASSWORD_LOGIN=1 a senha volta a liberar um aparelho", async () => {
  await prisma.device.create({ data: { name: "Celular do Felipe" } })
  vi.stubEnv("ALLOW_PASSWORD_LOGIN", "1")
  const res = await withPassword("teste123", "Celular novo")
  expect(res.status).toBe(200)
  expect(await prisma.device.count({ where: { revokedAt: null } })).toBe(2)
})

test("5 senhas erradas seguidas bloqueiam a senha por 15 minutos", async () => {
  for (let i = 1; i <= 4; i++) expect((await withPassword("errada")).status).toBe(401)
  const fifth = await withPassword("errada")
  expect([fifth.status, (await fifth.json()).error]).toEqual([401, "Senha incorreta. A senha ficou bloqueada por 15 min."])

  const started = performance.now()
  const locked = await withPassword("teste123")
  expect([locked.status, (await locked.json()).error]).toEqual([429, "Senha bloqueada por muitas tentativas. Tente de novo em 15 min."])
  expect(performance.now() - started).toBeLessThan(TEST_DELAY_MS) // nem confere a senha
  expect(await prisma.device.count()).toBe(0)

  const setting = await prisma.storeSetting.findUniqueOrThrow({ where: { id: 1 } })
  const minutes = (setting.loginLockedUntil!.getTime() - Date.now()) / 60_000
  expect(minutes).toBeGreaterThan(14.9)
  expect(minutes).toBeLessThanOrEqual(15)
})
test("20 senhas erradas ao mesmo tempo: só 5 são conferidas e a senha certa fica bloqueada", async () => {
  const results = await Promise.all(Array.from({ length: 20 }, () => withPassword("errada")))
  // Uma por vez: as 5 primeiras são conferidas (a 5ª bloqueia); as outras 15 já encontram o bloqueio.
  expect(results.map((r) => r.status).sort()).toEqual([...Array(5).fill(401), ...Array(15).fill(429)])
  const right = await withPassword("teste123")
  expect([right.status, (await right.json()).error]).toEqual([429, "Senha bloqueada por muitas tentativas. Tente de novo em 15 min."])
  expect(await prisma.device.count()).toBe(0)
  expect(await prisma.storeSetting.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({ loginFailures: 0 })
})
test("primeira senha errada sem a linha de configuração ainda criada, várias ao mesmo tempo", async () => {
  const results = await Promise.all(Array.from({ length: 3 }, () => withPassword("errada")))
  expect(results.map((r) => r.status)).toEqual([401, 401, 401])
  expect((await prisma.storeSetting.findUniqueOrThrow({ where: { id: 1 } })).loginFailures).toBe(3)
})

test("passado o bloqueio, a senha certa entra e zera a conta", async () => {
  await prisma.storeSetting.create({ data: { id: 1, loginFailures: 0, loginLockedUntil: new Date(Date.now() - 1000) } })
  expect((await withPassword("teste123")).status).toBe(200)
  expect(await prisma.storeSetting.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({ loginFailures: 0, loginLockedUntil: null })
})
test("acertar antes do 5º erro zera a conta", async () => {
  for (let i = 0; i < 4; i++) await withPassword("errada")
  expect((await prisma.storeSetting.findUniqueOrThrow({ where: { id: 1 } })).loginFailures).toBe(4)
  expect((await withPassword("teste123")).status).toBe(200)
  expect((await prisma.storeSetting.findUniqueOrThrow({ where: { id: 1 } })).loginFailures).toBe(0)
})
test("o contador de senha não mexe em loja aberta/fechada", async () => {
  await prisma.storeSetting.create({ data: { id: 1, isOpen: true } })
  await withPassword("errada")
  expect((await prisma.storeSetting.findUniqueOrThrow({ where: { id: 1 } })).isOpen).toBe(true)
})

test.each([
  ["SESSION_SECRET", ""],
  ["SESSION_SECRET", "curto"],
  ["ADMIN_PASSWORD", ""],
  ["ADMIN_PASSWORD", "1234567"],
])("%s = %j: login não configurado, com aviso no log", async (name, value) => {
  vi.stubEnv(name, value)
  const log = vi.spyOn(console, "error").mockImplementation(() => {})
  const res = await withPassword("teste123")
  expect([res.status, (await res.json()).error]).toEqual([500, "Login não configurado"])
  expect(log).toHaveBeenCalledWith(expect.stringContaining("SESSION_SECRET/ADMIN_PASSWORD"))
})
