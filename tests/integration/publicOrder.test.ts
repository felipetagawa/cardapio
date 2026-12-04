import { beforeEach, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { POST } from "@/app/api/orders/route"
import { setStoreOpen } from "@/lib/orders/service"
import { resetOrders } from "./db"
const body = async (over: object = {}) => ({
  customerName: "Ana", paymentMethod: "PIX", address: "Rua A, 10", lat: -21.05, lng: -49.69, addressInCity: true, pickup: false,
  total: 1, items: [{ productId: (await prisma.product.findFirstOrThrow({ where: { name: "Pizza" } })).id, quantity: 1, extraIds: [], price: 0.01 }], ...over,
})
const post = async (b: unknown) => POST(new Request("http://localhost/api/orders", { method: "POST", body: JSON.stringify(b) }))
beforeEach(resetOrders)
test("loja fechada recusa", async () => {
  const res = await post(await body())
  expect([res.status, (await res.json()).error]).toEqual([409, "Fechado agora"])
})
test("loja aberta: preço do cadastro e número curto", async () => {
  await setStoreOpen(true)
  const res = await post(await body())
  expect(res.status).toBe(201)
  expect(await res.json()).toMatchObject({ number: 1, total: 22, deliveryFee: 5 })
})
test("link do cliente não escolhe a taxa: mandar chargeDelivery não tira os R$ 5", async () => {
  await setStoreOpen(true)
  const res = await post(await body({ chargeDelivery: false }))
  expect(await res.json()).toMatchObject({ total: 22, deliveryFee: 5 })
})
test("sem nome é recusado", async () => {
  await setStoreOpen(true)
  expect((await post(await body({ customerName: "" }))).status).toBe(400)
})
test("sem endereço, sem pagamento ou sem itens é recusado", async () => {
  await setStoreOpen(true)
  expect((await post(await body({ address: "" }))).status).toBe(400)
  expect((await post(await body({ paymentMethod: null }))).status).toBe(400)
  expect((await post(await body({ items: [] }))).status).toBe(400)
})
test("pedido do link entra na fila como WEB, com a mensagem montada no servidor", async () => {
  await setStoreOpen(true)
  const res = await post(await body({ pickup: true, paid: true, lat: null, lng: null, addressInCity: false, neighborhood: "Centro" }))
  const json = await res.json()
  expect(json.message).toContain("*NOVO PEDIDO #1*")
  expect(json.message).toContain("1x Pizza | R$ 17,00")
  expect(json.message).toContain("Rua A, 10 - Centro")
  const order = await prisma.order.findFirstOrThrow()
  expect(order).toMatchObject({ source: "WEB", stage: "QUEUED", pickup: false, paid: false, addressNeedsCheck: true, total: 22 })
})
test("mais de 30 linhas é recusado", async () => {
  await setStoreOpen(true)
  const [line] = (await body()).items
  const items = Array.from({ length: 31 }, () => line)
  const res = await post(await body({ items }))
  expect(res.status).toBe(400)
})
test("endereço com mais de 200 letras é recusado", async () => {
  await setStoreOpen(true)
  expect((await post(await body({ address: "a".repeat(201) }))).status).toBe(400)
  expect((await post(await body({ address: "a".repeat(200) }))).status).toBe(201)
})
test("nome e bairro compridos demais são recusados", async () => {
  await setStoreOpen(true)
  expect((await post(await body({ customerName: "a".repeat(81) }))).status).toBe(400)
  expect((await post(await body({ neighborhood: "a".repeat(81) }))).status).toBe(400)
})
test("observação do corpo é ignorada no pedido do link", async () => {
  await setStoreOpen(true)
  expect((await post(await body({ note: "x" }))).status).toBe(201)
  expect((await prisma.order.findFirstOrThrow()).note).toBeNull()
})
