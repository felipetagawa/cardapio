import { beforeEach, expect, test, vi } from "vitest"
import prisma from "@/lib/prisma"
import { POST as create } from "@/app/api/admin/orders/route"
import { PATCH } from "@/app/api/admin/orders/[id]/route"
import { POST as act } from "@/app/api/admin/orders/[id]/action/route"
import { GET as queue } from "@/app/api/admin/queue/route"
import { PUT as store } from "@/app/api/admin/store/route"
import { resetOrders } from "./db"
import { signIn } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))

const json = (method: string, body: unknown) => new Request("http://localhost/x", { method, body: JSON.stringify(body) })
const item = async () => ({ productId: (await prisma.product.findFirstOrThrow({ where: { name: "Bauru" } })).id, quantity: 1, extraIds: [] })
beforeEach(async () => {
  await signIn()
  await resetOrders()
})

test("lançar, ficar pronto e aparecer na fila", async () => {
  const res = await create(json("POST", { pickup: true, items: [await item()] }))
  expect(res.status).toBe(201)
  const { order } = await res.json()
  expect((await act(json("POST", { action: "ready" }), { params: { id: String(order.id) } })).status).toBe(200)
  const body = await (await queue(new Request("http://localhost/x"))).json()
  expect(body.orders[0]).toMatchObject({ id: order.id, stage: "READY", pickup: true, deliveryFee: 0 })
})
test("ação fora da etapa devolve 409", async () => {
  const { order } = await (await create(json("POST", { pickup: false, items: [await item()] }))).json()
  const res = await act(json("POST", { action: "ready" }), { params: { id: String(order.id) } })
  expect([res.status, (await res.json()).error]).toEqual([409, "Esse pedido não está nessa etapa"])
})
test("entrada inválida devolve 400", async () => {
  expect((await PATCH(json("PATCH", { items: "x" }), { params: { id: "1" } })).status).toBe(400)
})
test("abrir a loja", async () => {
  expect(await (await store(json("PUT", { isOpen: true }))).json()).toEqual({ isOpen: true })
})
test("pronto com mudança não vista devolve 409", async () => {
  const first = await item()
  const { order } = await (await create(json("POST", { pickup: true, items: [first] }))).json()
  const edit = await PATCH(json("PATCH", { pickup: true, items: [{ ...first, quantity: 2 }] }), { params: { id: String(order.id) } })
  expect((await edit.json()).order.altered).toBe(true)
  const res = await act(json("POST", { action: "ready" }), { params: { id: String(order.id) } })
  expect([res.status, (await res.json()).error]).toEqual([409, "Veja a mudança antes de marcar pronto"])
})
test("desfazer retirado pela rota", async () => {
  const { order } = await (await create(json("POST", { pickup: true, items: [await item()] }))).json()
  const params = { params: { id: String(order.id) } }
  await act(json("POST", { action: "ready" }), params)
  await act(json("POST", { action: "dispatch" }), params)
  const res = await act(json("POST", { action: "unpickup" }), params)
  expect([res.status, (await res.json()).order.stage]).toEqual([200, "READY"])
})
test("tirar ingrediente: grava, devolve e não vale para bebida", async () => {
  const pizza = (await prisma.product.findFirstOrThrow({ where: { name: "Pizza" } })).id
  const res = await create(json("POST", { pickup: true, items: [{ productId: pizza, quantity: 2, extraIds: [], removals: ["Tomate", " tomate "] }] }))
  const { order } = await res.json()
  expect(order.items[0]).toMatchObject({ name: "Pizza", quantity: 2, removals: ["Tomate"] })
  const coca = (await prisma.product.findFirstOrThrow({ where: { name: "Coca-Cola 2 L" } })).id
  const drink = await create(json("POST", { pickup: true, items: [{ productId: coca, quantity: 1, extraIds: [], removals: ["gelo"] }] }))
  expect([drink.status, (await drink.json()).error]).toEqual([400, "Coca-Cola 2 L não aceita tirar ingrediente"])
})
