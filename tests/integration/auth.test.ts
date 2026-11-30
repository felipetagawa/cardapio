import { beforeEach, expect, test, vi } from "vitest"
import prisma from "@/lib/prisma"
import { GET as customers } from "@/app/api/admin/customers/route"
import { POST as dispatch } from "@/app/api/admin/dispatch/route"
import { POST as createOrder } from "@/app/api/admin/orders/route"
import { GET as getOrder, PATCH as patchOrder } from "@/app/api/admin/orders/[id]/route"
import { POST as act } from "@/app/api/admin/orders/[id]/action/route"
import { GET as queue } from "@/app/api/admin/queue/route"
import { PUT as store } from "@/app/api/admin/store/route"
import { POST as createProduct } from "@/app/api/products/route"
import { DELETE as deleteProduct, PUT as putProduct } from "@/app/api/products/[id]/route"
import { POST as createCategory } from "@/app/api/categories/route"
import { DELETE as deleteCategory, PUT as putCategory } from "@/app/api/categories/[id]/route"
import { POST as createExtra } from "@/app/api/extras/route"
import { DELETE as deleteExtra, PUT as putExtra } from "@/app/api/extras/[id]/route"
import { GET as listDevices } from "@/app/api/admin/devices/route"
import { POST as createCode } from "@/app/api/admin/devices/codes/route"
import { DELETE as removeDevice } from "@/app/api/admin/devices/[id]/route"
import { createSessionToken, hmac } from "@/lib/auth/session"
import { resetOrders } from "./db"
import { signIn, signOut, useToken } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))

const req = (method: string, body?: unknown) =>
  new Request("http://localhost/x", { method, body: body === undefined ? undefined : JSON.stringify(body) })
const id = { params: { id: "1" } }

// Cada rota protegida, chamada direto (como se o middleware tivesse sido pulado).
const protectedCalls: [string, () => Promise<Response>][] = [
  ["GET /api/admin/customers", () => customers(req("GET"))],
  ["POST /api/admin/dispatch", () => dispatch(req("POST", { orderIds: [1] }))],
  ["POST /api/admin/orders", () => createOrder(req("POST", { pickup: true, items: [] }))],
  ["GET /api/admin/orders/1", () => getOrder(req("GET"), id)],
  ["PATCH /api/admin/orders/1", () => patchOrder(req("PATCH", { pickup: true, items: [] }), id)],
  ["POST /api/admin/orders/1/action", () => act(req("POST", { action: "cancel" }), id)],
  ["GET /api/admin/queue", () => queue(req("GET"))],
  ["PUT /api/admin/store", () => store(req("PUT", { isOpen: true }))],
  ["POST /api/products", () => createProduct(req("POST", { name: "X", price: 1, categoryId: 1 }))],
  ["PUT /api/products/1", () => putProduct(req("PUT", { name: "X" }), id)],
  ["DELETE /api/products/1", () => deleteProduct(req("DELETE"), id)],
  ["POST /api/categories", () => createCategory(req("POST", { name: "X" }))],
  ["PUT /api/categories/1", () => putCategory(req("PUT", { name: "X" }), id)],
  ["DELETE /api/categories/1", () => deleteCategory(req("DELETE"), id)],
  ["POST /api/extras", () => createExtra(req("POST", { name: "X", price: "1", categoryId: "1" }))],
  ["PUT /api/extras/1", () => putExtra(req("PUT", { name: "X", price: "1", categoryId: "1" }), id)],
  ["DELETE /api/extras/1", () => deleteExtra(req("DELETE"), id)],
  ["GET /api/admin/devices", () => listDevices(req("GET"))],
  ["POST /api/admin/devices/codes", () => createCode(req("POST", { deviceName: "Estranho" }))],
  ["DELETE /api/admin/devices/x", () => removeDevice(req("DELETE"), { params: { id: "x" } })],
]

beforeEach(async () => {
  signOut()
  await resetOrders()
})

test.each(protectedCalls)("%s sem cookie de sessão devolve 401", async (_name, call) => {
  const res = await call()
  expect([res.status, (await res.json()).error]).toEqual([401, "Faça login de novo"])
})

test("sem sessão nada é gravado nem apagado", async () => {
  const before = await Promise.all([prisma.product.count(), prisma.category.count(), prisma.extra.count()])
  for (const [, call] of protectedCalls) await call()
  const after = await Promise.all([prisma.product.count(), prisma.category.count(), prisma.extra.count()])
  expect(after).toEqual(before)
  expect(await prisma.order.count()).toBe(0)
  expect(await prisma.storeSetting.count()).toBe(0)
  expect(await prisma.deviceCode.count()).toBe(0)
})

test("cookie com assinatura errada também devolve 401", async () => {
  vi.stubEnv("SESSION_SECRET", "x".repeat(32))
  await signIn()
  vi.unstubAllEnvs()
  expect((await queue(req("GET"))).status).toBe(401)
})

test("cookie do formato antigo (só prazo e assinatura) devolve 401", async () => {
  const expires = String(Date.now() + 864e5)
  useToken(`${expires}.${await hmac(process.env.SESSION_SECRET!, expires)}`)
  expect((await queue(req("GET"))).status).toBe(401)
})

test("cookie assinado de um aparelho que não existe no banco devolve 401", async () => {
  useToken(await createSessionToken("aparelhoinventado", process.env.SESSION_SECRET!, Date.now()))
  for (const [, call] of protectedCalls) expect((await call()).status).toBe(401)
})

test("aparelho removido recebe 401 em todas as rotas protegidas", async () => {
  const device = await signIn("Removido")
  await prisma.device.update({ where: { id: device }, data: { revokedAt: new Date() } })
  for (const [, call] of protectedCalls) expect((await call()).status).toBe(401)
})

test("com sessão a rota responde normalmente", async () => {
  await signIn()
  const res = await queue(req("GET"))
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ orders: [], isOpen: false })
})
