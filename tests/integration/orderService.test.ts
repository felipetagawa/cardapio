import { beforeEach, describe, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { createOrder, updateOrder, applyOrderAction, dispatchOrders, listQueue } from "@/lib/orders/service"
import { ItemsLockedError } from "@/lib/domain/stage"
import { ChangeNotSeenError, ValidationError } from "@/lib/orders/types"
import { resetOrders } from "./db"

const now = new Date("2026-10-27T20:00:00-03:00")
const pid = async (name: string) => (await prisma.product.findFirstOrThrow({ where: { name } })).id
const eid = async (name: string) => (await prisma.extra.findFirstOrThrow({ where: { name } })).id
const input = async (over: object = {}) => ({
  customerName: "Ana", customerPhone: null, pickup: false, address: "Rua A, 10", neighborhood: "Centro",
  lat: -21.05, lng: -49.69, addressInCity: true, note: null, paymentMethod: "PIX" as const, changeFor: null, paid: false,
  items: [{ productId: await pid("Calabresa"), quantity: 1, extraIds: [] }], ...over,
})

beforeEach(resetOrders)

describe("createOrder", () => {
  test("pedido completo entra na fila com número 1, depois 2", async () => {
    const a = await createOrder(await input(), { source: "PANEL", now })
    const b = await createOrder(await input(), { source: "PANEL", now })
    expect([a.stage, a.number, b.number]).toEqual(["QUEUED", 1, 2])
  })
  test("às 6h do dia seguinte o número recomeça", async () => {
    await createOrder(await input(), { source: "PANEL", now })
    const next = await createOrder(await input(), { source: "PANEL", now: new Date("2026-10-28T06:30:00-03:00") })
    expect(next.number).toBe(1)
  })
  test("cinco pedidos ao mesmo tempo ganham números diferentes", async () => {
    const i = await input()
    const orders = await Promise.all(Array.from({ length: 5 }, () => createOrder(i, { source: "WEB", now })))
    expect(orders.map((o) => o.number).sort()).toEqual([1, 2, 3, 4, 5])
  })
  test("preço vem do cadastro: calabresa 15 + entrega 5", async () => {
    expect(await createOrder(await input(), { source: "WEB", now })).toMatchObject({ subtotal: 15, deliveryFee: 5, total: 20 })
  })
  test("sem endereço vira rascunho", async () => {
    expect((await createOrder(await input({ address: null, lat: null, lng: null }), { source: "PANEL", now })).stage).toBe("DRAFT")
  })
  test("endereço sem ponto no mapa entra na fila marcado para confirmar", async () => {
    const o = await createOrder(await input({ lat: null, lng: null }), { source: "PANEL", now })
    expect([o.stage, o.addressNeedsCheck]).toEqual(["QUEUED", true])
  })
  test("acréscimo em doce é recusado", async () => {
    const i = await input({ items: [{ productId: await pid("Beijinho"), quantity: 1, extraIds: [await eid("Bacon")] }] })
    await expect(createOrder(i, { source: "PANEL", now })).rejects.toThrow(ValidationError)
  })
})

describe("updateOrder", () => {
  test("pronto que ganha item volta para a fila, ALTERADO e sem impressão", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "printed", { now })
    await applyOrderAction(o.id, "ready", { now })
    const u = await updateOrder(o.id, await input({ items: [{ productId: await pid("Calabresa"), quantity: 2, extraIds: [] }] }), { now })
    expect(u).toMatchObject({ stage: "QUEUED", altered: true, everChanged: true, printed: false, lastChange: { summary: "+1 Calabresa" } })
  })
  test("pronto com troca só de pagamento continua pronto e impresso", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "printed", { now })
    await applyOrderAction(o.id, "ready", { now })
    const u = await updateOrder(o.id, await input({ paymentMethod: "DINHEIRO", changeFor: 50 }), { now })
    expect(u).toMatchObject({ stage: "READY", printed: true, altered: false, lastChange: null })
  })
  test("pedido que saiu não aceita item novo", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "ready", { now })
    await dispatchOrders([o.id], { now })
    const more = await input({ items: [{ productId: await pid("Calabresa"), quantity: 3, extraIds: [] }] })
    await expect(updateOrder(o.id, more, { now })).rejects.toThrow(ItemsLockedError)
  })
  test("pedido que saiu não aceita endereço novo, mas aceita pagamento", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "ready", { now })
    await dispatchOrders([o.id], { now })
    await expect(updateOrder(o.id, await input({ address: "Rua B, 20" }), { now })).rejects.toThrow(ItemsLockedError)
    expect(await updateOrder(o.id, await input({ paid: true, paymentMethod: "CARTAO" }), { now })).toMatchObject({ stage: "OUT", paid: true })
  })
  test("pedido que saiu ignora mapa, bairro e nome, mas troca o pagamento", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "ready", { now })
    await dispatchOrders([o.id], { now })
    const u = await updateOrder(o.id, await input({ lat: -20.1, lng: -48.2, neighborhood: "Outro", customerName: "Beto", paymentMethod: "CARTAO" }), { now })
    expect(u).toMatchObject({ stage: "OUT", paymentMethod: "CARTAO", lat: -21.05, lng: -49.69, neighborhood: "Centro", customerName: "Ana" })
  })
  test("pedido alterado só fica pronto depois de 'Vi a mudança'", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await updateOrder(o.id, await input({ items: [{ productId: await pid("Calabresa"), quantity: 2, extraIds: [] }] }), { now })
    await expect(applyOrderAction(o.id, "ready", { now })).rejects.toThrow(ChangeNotSeenError)
    await applyOrderAction(o.id, "ackChange", { now: new Date(now.getTime() + 1000) })
    expect((await applyOrderAction(o.id, "ready", { now: new Date(now.getTime() + 2000) })).stage).toBe("READY")
  })
})

test("despacho é tudo ou nada", async () => {
  const a = await createOrder(await input(), { source: "PANEL", now })
  const b = await createOrder(await input(), { source: "PANEL", now })
  await applyOrderAction(a.id, "ready", { now })
  await expect(dispatchOrders([a.id, b.id], { now })).rejects.toThrow()
  expect((await listQueue()).find((o) => o.id === a.id)?.stage).toBe("READY")
})
