import { beforeEach, expect, test, vi } from "vitest"
import prisma from "@/lib/prisma"
import { POST as create } from "@/app/api/admin/orders/route"
import { DELETE } from "@/app/api/admin/orders/[id]/route"
import { resetOrders, resetPrinting } from "./db"
import { signIn, signOut } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))

const json = (method: string, body?: unknown) =>
  new Request("http://localhost/x", { method, body: body === undefined ? undefined : JSON.stringify(body) })

async function newOrder() {
  const product = await prisma.product.findFirstOrThrow({ where: { name: "Frango c/ Catupiry" } })
  const extra = await prisma.extra.findFirstOrThrow()
  const res = await create(json("POST", { pickup: true, items: [{ productId: product.id, quantity: 2, extraIds: [extra.id] }] }))
  return (await res.json()).order as { id: number; number: number }
}

beforeEach(async () => {
  await resetPrinting() // com estação pareada, o pedido já nasce com o cupom que o teste cria
  await resetOrders()
  await signIn()
})

test("apaga o pedido com itens, acréscimos e cupons da impressora", async () => {
  const order = await newOrder()
  // Cupom pendente na fila da impressora (como quando a estação está ligada).
  const { businessDay } = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
  await prisma.printJob.create({ data: { orderId: order.id, openOrderId: order.id, businessDay, kind: "NEW" } })
  expect(await prisma.orderItem.count({ where: { orderId: order.id } })).toBe(1)
  expect(await prisma.printJob.count({ where: { orderId: order.id } })).toBe(1)

  const res = await DELETE(json("DELETE"), { params: { id: String(order.id) } })
  expect([res.status, await res.json()]).toEqual([200, { deleted: { id: order.id, number: order.number } }])
  expect(await prisma.order.count({ where: { id: order.id } })).toBe(0)
  expect(await prisma.orderItem.count({ where: { orderId: order.id } })).toBe(0)
  expect(await prisma.orderItemExtra.count()).toBe(0)
  expect(await prisma.printJob.count({ where: { orderId: order.id } })).toBe(0)
})

test("não cria cupom novo ao apagar", async () => {
  const keep = await newOrder()
  const gone = await newOrder()
  const before = await prisma.printJob.count({ where: { orderId: keep.id } })
  await DELETE(json("DELETE"), { params: { id: String(gone.id) } })
  expect(await prisma.printJob.count()).toBe(before)
})

test("pedido que não existe (ou já apagado) devolve 404", async () => {
  const order = await newOrder()
  await DELETE(json("DELETE"), { params: { id: String(order.id) } })
  const again = await DELETE(json("DELETE"), { params: { id: String(order.id) } })
  expect(again.status).toBe(404)
})

test("sem sessão devolve 401 e não apaga", async () => {
  const order = await newOrder()
  signOut()
  const res = await DELETE(json("DELETE"), { params: { id: String(order.id) } })
  expect(res.status).toBe(401)
  expect(await prisma.order.count({ where: { id: order.id } })).toBe(1)
})
