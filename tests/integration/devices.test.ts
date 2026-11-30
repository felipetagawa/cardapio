import { beforeEach, expect, test, vi } from "vitest"
import prisma from "@/lib/prisma"
import { POST as login } from "@/app/api/login/route"
import { POST as logout } from "@/app/api/logout/route"
import { GET as listDevices } from "@/app/api/admin/devices/route"
import { POST as createCode } from "@/app/api/admin/devices/codes/route"
import { DELETE as removeDevice } from "@/app/api/admin/devices/[id]/route"
import { GET as queue } from "@/app/api/admin/queue/route"
import { loginDelays } from "@/lib/auth/login"
import { SESSION_COOKIE, parseSessionToken } from "@/lib/auth/session"
import { resetDevices, resetOrders } from "./db"
import { currentToken, setCookies, signIn, signOut, useToken } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))

const DAY = 864e5
const json = (method: string, body?: unknown) =>
  new Request("http://localhost/x", { method, body: body === undefined ? undefined : JSON.stringify(body) })
const tokenFrom = (res: Response) => res.headers.get("set-cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1]

async function newCode(deviceName = "Celular da Maria"): Promise<string> {
  const res = await createCode(json("POST", { deviceName }))
  expect(res.status).toBe(201)
  return (await res.json()).code
}
const redeem = (code: string) => login(json("POST", { code }))

beforeEach(async () => {
  loginDelays.wrongPasswordMs = 5
  signOut()
  await resetDevices()
  await resetOrders()
})

test("liberar um celular novo com código, do começo ao fim", async () => {
  const felipe = await signIn("Celular do Felipe")
  const res = await createCode(json("POST", { deviceName: "Celular da Maria" }))
  expect(res.status).toBe(201)
  const body = await res.json()
  expect(body.code).toMatch(/^\d{6}$/)
  expect(new Date(body.expiresAt).getTime() - Date.now()).toBeGreaterThan(9.9 * 60_000)

  // O código não fica guardado em texto.
  const stored = await prisma.deviceCode.findFirstOrThrow()
  expect(stored).toMatchObject({ deviceName: "Celular da Maria", createdByDeviceId: felipe, usedAt: null })
  expect(stored.codeHash).not.toContain(body.code)

  // O celular novo, sem cookie, digita o código.
  signOut()
  const entered = await redeem(` ${body.code.slice(0, 3)} ${body.code.slice(3)} `)
  expect(entered.status).toBe(200)
  const token = tokenFrom(entered)
  const maria = await prisma.device.findFirstOrThrow({ where: { name: "Celular da Maria" } })
  expect((await parseSessionToken(token, process.env.SESSION_SECRET!, Date.now()))?.deviceId).toBe(maria.id)

  // E já abre o painel, aparecendo como "este aparelho".
  useToken(token)
  const list = await (await listDevices(json("GET"))).json()
  expect(list.devices.map((d: { name: string; current: boolean }) => [d.name, d.current])).toEqual([
    ["Celular do Felipe", false],
    ["Celular da Maria", true],
  ])
})

test("o código serve uma vez só", async () => {
  await signIn()
  const code = await newCode()
  signOut()
  expect((await redeem(code)).status).toBe(200)
  const again = await redeem(code)
  expect([again.status, (await again.json()).error]).toEqual([401, "Código errado ou vencido. Confira os números ou peça um código novo."])
  expect(await prisma.device.count({ where: { name: "Celular da Maria" } })).toBe(1)
})

test("dois celulares com o mesmo código ao mesmo tempo: só um entra", async () => {
  await signIn()
  const code = await newCode()
  signOut()
  const results = await Promise.all(Array.from({ length: 5 }, () => redeem(code)))
  expect(results.map((r) => r.status).sort()).toEqual([200, 401, 401, 401, 401])
  expect(await prisma.device.count({ where: { name: "Celular da Maria" } })).toBe(1)
})

test("código vencido (mais de 10 minutos) não serve", async () => {
  await signIn()
  const code = await newCode()
  await prisma.deviceCode.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } })
  signOut()
  expect((await redeem(code)).status).toBe(401)
})

test("4 códigos errados ainda deixam usar o certo", async () => {
  await signIn()
  const code = await newCode()
  const wrong = code === "000000" ? "111111" : "000000"
  signOut()
  for (let i = 0; i < 4; i++) expect((await redeem(wrong)).status).toBe(401)
  expect((await redeem(code)).status).toBe(200)
})

test("5 códigos errados invalidam o código que estava valendo", async () => {
  await signIn()
  const code = await newCode()
  const wrong = code === "000000" ? "111111" : "000000"
  signOut()
  for (let i = 0; i < 5; i++) expect((await redeem(wrong)).status).toBe(401)
  expect((await redeem(code)).status).toBe(401)
  expect(await prisma.device.count({ where: { name: "Celular da Maria" } })).toBe(0)
})

test("20 códigos errados ao mesmo tempo: só 5 são conferidos e o código certo já não serve", async () => {
  await signIn()
  const code = await newCode()
  const wrong = code === "000000" ? "111111" : "000000"
  signOut()
  const results = await Promise.all(Array.from({ length: 20 }, () => redeem(wrong)))
  expect(results.every((r) => r.status === 401)).toBe(true)
  // Cada tentativa segura a linha do código enquanto confere e conta o erro. As 5 primeiras contam;
  // da 6ª em diante o código já não está valendo e nada é conferido nem contado: fica exatamente 5.
  expect((await prisma.deviceCode.findFirstOrThrow()).failedAttempts).toBe(5)
  expect((await redeem(code)).status).toBe(401)
  expect(await prisma.device.count({ where: { name: "Celular da Maria" } })).toBe(0)
})

test("código mal digitado avisa e não conta como erro", async () => {
  await signIn()
  await newCode()
  signOut()
  const res = await redeem("12345")
  expect([res.status, (await res.json()).error]).toEqual([400, "O código tem 6 números"])
  expect((await prisma.deviceCode.findFirstOrThrow()).failedAttempts).toBe(0)
})

test("gerar outro código invalida o anterior", async () => {
  await signIn()
  const first = await newCode("Celular da Maria")
  const second = await newCode("Celular do João")
  signOut()
  if (first !== second) expect((await redeem(first)).status).toBe(401)
  expect((await redeem(second)).status).toBe(200)
  expect(await prisma.device.findFirst({ where: { name: "Celular do João" } })).not.toBeNull()
})

test("gerar código pede um nome", async () => {
  await signIn()
  const res = await createCode(json("POST", { deviceName: " " }))
  expect([res.status, (await res.json()).error]).toEqual([400, "Dê um nome para o aparelho novo"])
})

test("aparelho removido perde o acesso na hora", async () => {
  // O celular perdido tem um cookie válido, assinado, e ainda entra...
  const lost = await signIn("Celular perdido")
  const lostToken = currentToken()
  expect((await queue(json("GET"))).status).toBe(200)

  // ...até o Felipe remover pelo celular dele.
  await signIn("Celular do Felipe")
  const res = await removeDevice(json("DELETE"), { params: { id: lost } })
  expect([res.status, await res.json()]).toEqual([200, { ok: true, removedSelf: false }])

  useToken(lostToken)
  const denied = await queue(json("GET"))
  expect([denied.status, (await denied.json()).error]).toEqual([401, "Faça login de novo"])
  expect((await listDevices(json("GET"))).status).toBe(401)
})

test("o aparelho removido some da lista", async () => {
  await signIn("Celular do Felipe")
  const lost = await prisma.device.create({ data: { name: "Celular perdido" } })
  await removeDevice(json("DELETE"), { params: { id: lost.id } })
  const list = await (await listDevices(json("GET"))).json()
  expect(list.devices.map((d: { name: string }) => d.name)).toEqual(["Celular do Felipe"])
})

test("remover aparelho que não existe (ou já removido) devolve 404", async () => {
  await signIn()
  expect((await removeDevice(json("DELETE"), { params: { id: "naoexiste" } })).status).toBe(404)
})

test("remover o próprio aparelho tira ele do painel", async () => {
  const me = await signIn()
  const res = await removeDevice(json("DELETE"), { params: { id: me } })
  expect(await res.json()).toEqual({ ok: true, removedSelf: true })
  expect((await queue(json("GET"))).status).toBe(401)
})

test("sair do painel remove este aparelho e apaga o cookie", async () => {
  const me = await signIn()
  const res = await logout()
  expect(res.headers.get("set-cookie")).toMatch(/jp_session=;.*Max-Age=0/i)
  expect((await prisma.device.findUniqueOrThrow({ where: { id: me } })).revokedAt).not.toBeNull()
})

test("último uso é gravado, mas no máximo a cada 5 minutos", async () => {
  const me = await signIn()
  const old = new Date(Date.now() - 10 * 60_000)
  await prisma.device.update({ where: { id: me }, data: { lastSeenAt: old } })
  await queue(json("GET"))
  const touched = (await prisma.device.findUniqueOrThrow({ where: { id: me } })).lastSeenAt
  expect(Date.now() - touched.getTime()).toBeLessThan(5000)

  const recent = new Date(Date.now() - 2 * 60_000)
  await prisma.device.update({ where: { id: me }, data: { lastSeenAt: recent } })
  await queue(json("GET"))
  expect((await prisma.device.findUniqueOrThrow({ where: { id: me } })).lastSeenAt).toEqual(recent)
})

test("faltando menos de 6 meses, a rota devolve o cookie com mais 1 ano", async () => {
  const me = await signIn("Celular do Felipe", Date.now() - 200 * DAY) // vence em 165 dias
  expect((await queue(json("GET"))).status).toBe(200)
  const renewed = setCookies.find((c) => c.name === SESSION_COOKIE)
  const claims = await parseSessionToken(renewed?.value, process.env.SESSION_SECRET!, Date.now())
  expect(claims?.deviceId).toBe(me)
  expect(claims!.expiresMs - Date.now()).toBeGreaterThan(364 * DAY)
})

test("com mais de 6 meses pela frente, o cookie fica como está", async () => {
  await signIn("Celular do Felipe", Date.now() - 100 * DAY)
  expect((await queue(json("GET"))).status).toBe(200)
  expect(setCookies).toEqual([])
})
