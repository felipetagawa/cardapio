import { beforeEach, describe, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { createOrder, updateOrder, applyOrderAction, dispatchOrders, findCustomer, listQueue } from "@/lib/orders/service"
import { ItemsLockedError } from "@/lib/domain/stage"
import { ChangeNotSeenError, ValidationError } from "@/lib/orders/types"
import { resetOrders } from "./db"

const now = new Date("2026-10-27T20:00:00-03:00")
const pid = async (name: string) => (await prisma.product.findFirstOrThrow({ where: { name } })).id
const eid = async (name: string) => (await prisma.extra.findFirstOrThrow({ where: { name } })).id
const input = async (over: object = {}) => ({
  customerName: "Ana", customerPhone: null, pickup: false, address: "Rua A, 10", neighborhood: "Centro",
  lat: -21.05, lng: -49.69, addressInCity: true, note: null, paymentMethod: "PIX" as const, split: null, changeFor: null, paid: false,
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
  test("painel escolhe a taxa: desligada sem taxa, ligada R$ 5 (mesmo acima de R$ 30)", async () => {
    expect(await createOrder(await input({ chargeDelivery: false }), { source: "PANEL", now })).toMatchObject({ subtotal: 15, deliveryFee: 0, total: 15 })
    const big = await input({ chargeDelivery: true, items: [{ productId: await pid("Calabresa"), quantity: 2, extraIds: [] }] })
    expect(await createOrder(big, { source: "PANEL", now })).toMatchObject({ subtotal: 30, deliveryFee: 5, total: 35 })
  })
  test("editar com a taxa desligada tira a taxa; sem dizer nada, segue a regra de antes", async () => {
    const o = await createOrder(await input(), { source: "WEB", now })
    expect(o.deliveryFee).toBe(5)
    expect(await updateOrder(o.id, await input({ chargeDelivery: false }), { now })).toMatchObject({ deliveryFee: 0, total: 15 })
    expect(await updateOrder(o.id, await input(), { now })).toMatchObject({ deliveryFee: 5, total: 20 })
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

describe("observação mudada depois de entrar na fila", () => {
  const later = new Date(now.getTime() + 60_000)
  test("na fila: fica ALTERADO e só fica pronto depois de 'Vi a mudança'", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    const u = await updateOrder(o.id, await input({ note: "sem azeitona" }), { now: later })
    expect(u).toMatchObject({ stage: "QUEUED", altered: true, lastChange: { summary: "Obs.: sem azeitona" } })
    await expect(applyOrderAction(o.id, "ready", { now: later })).rejects.toThrow(ChangeNotSeenError)
  })
  test("pronto: continua pronto, mas fica ALTERADO", async () => {
    const o = await createOrder(await input({ note: "portão azul" }), { source: "PANEL", now })
    await applyOrderAction(o.id, "ready", { now })
    expect(await updateOrder(o.id, await input({ note: null }), { now: later })).toMatchObject({ stage: "READY", altered: true })
  })
  test("rascunho e pedido que saiu não ficam ALTERADO", async () => {
    const draft = await createOrder(await input({ address: null, lat: null, lng: null }), { source: "PANEL", now })
    expect((await updateOrder(draft.id, await input({ address: null, lat: null, lng: null, note: "x" }), { now: later })).altered).toBe(false)
    const out = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(out.id, "ready", { now })
    await dispatchOrders([out.id], { now })
    expect(await updateOrder(out.id, await input({ note: "troco certo" }), { now: later })).toMatchObject({ stage: "OUT", altered: false })
  })
  test("endereço e pagamento mudados não deixam ALTERADO", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    const u = await updateOrder(o.id, await input({ address: "Rua B, 20", paymentMethod: "CARTAO", paid: true }), { now: later })
    expect(u).toMatchObject({ stage: "QUEUED", altered: false, lastChange: { summary: "Endereço alterado" } })
  })
})

describe("pedido que saiu", () => {
  test("endereço antigo sem espaço depois da vírgula volta do painel como 'Rua A, 10': não conta como mudança", async () => {
    const o = await createOrder(await input({ address: "Rua A,10" }), { source: "PANEL", now })
    await applyOrderAction(o.id, "ready", { now })
    await dispatchOrders([o.id], { now })
    const u = await updateOrder(o.id, await input({ address: "Rua A, 10", paymentMethod: "CARTAO" }), { now })
    expect(u).toMatchObject({ stage: "OUT", address: "Rua A,10", paymentMethod: "CARTAO" })
    await expect(updateOrder(o.id, await input({ address: "Rua B, 10" }), { now })).rejects.toThrow(ItemsLockedError)
  })
})

describe("desfazer retirada e entrega", () => {
  test("retirado volta a pronto e sai do histórico de encerrados", async () => {
    const o = await createOrder(await input({ pickup: true, address: null }), { source: "PANEL", now })
    await applyOrderAction(o.id, "ready", { now })
    await applyOrderAction(o.id, "dispatch", { now })
    const back = await applyOrderAction(o.id, "unpickup", { now })
    expect(back.stage).toBe("READY")
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).doneAt).toBeNull()
    expect((await listQueue(now)).map((q) => q.id)).toContain(o.id)
  })
  test("entregue volta para a rua", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "ready", { now })
    await dispatchOrders([o.id], { now })
    await applyOrderAction(o.id, "deliver", { now })
    expect((await applyOrderAction(o.id, "undeliver", { now })).stage).toBe("OUT")
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).doneAt).toBeNull()
  })
})

test("edições ao mesmo tempo não duplicam os itens", async () => {
  const o = await createOrder(await input(), { source: "PANEL", now })
  const two = await input({ items: [{ productId: await pid("Calabresa"), quantity: 2, extraIds: [] }] })
  await Promise.all(Array.from({ length: 4 }, () => updateOrder(o.id, two, { now })))
  const items = await prisma.orderItem.findMany({ where: { orderId: o.id } })
  expect(items.map((i) => i.quantity)).toEqual([2])
})

test("pedido mostra o dia de trabalho em que entrou", async () => {
  const late = await createOrder(await input(), { source: "PANEL", now: new Date("2026-10-28T01:30:00-03:00") })
  expect(late.businessDay).toBe("2026-10-27")
})

test("duas formas: guarda, muda e recusa a parte que passa do total", async () => {
  const split = { method: "PIX" as const, amount: 5 }
  const o = await createOrder(await input({ paymentMethod: "DINHEIRO", split }), { source: "PANEL", now })
  expect(o).toMatchObject({ paymentMethod: "DINHEIRO", split })
  await expect(updateOrder(o.id, await input({ paymentMethod: "DINHEIRO", split: { method: "PIX", amount: o.total } }), { now })).rejects.toThrow("menor que o total")
  expect(await updateOrder(o.id, await input({ paymentMethod: "DINHEIRO", split: null }), { now })).toMatchObject({ split: null })
})

test("a Fila mostra só o dia de trabalho, e o pedido de antes continua guardado", async () => {
  const old = await createOrder(await input(), { source: "PANEL", now })
  // 5h59 do dia seguinte ainda é a mesma noite; às 6h a Fila começa vazia.
  expect((await listQueue(new Date("2026-10-28T05:59:00-03:00"))).map((q) => q.id)).toEqual([old.id])
  expect(await listQueue(new Date("2026-10-28T06:00:00-03:00"))).toEqual([])
  expect(await prisma.order.findUnique({ where: { id: old.id } })).toMatchObject({ stage: "QUEUED" })
})

test("cliente conhecido diz se o endereço ficou para confirmar", async () => {
  await createOrder(await input({ customerPhone: "5517999990000" }), { source: "PANEL", now })
  expect(await findCustomer("17999990000")).toMatchObject({ address: "Rua A, 10", inCity: true })
  await createOrder(await input({ customerPhone: "5517999990000", address: "Rua Longe, 1", addressInCity: false }), { source: "PANEL", now: new Date(now.getTime() + 1000) })
  expect(await findCustomer("17999990000")).toMatchObject({ address: "Rua Longe, 1", inCity: false })
})

test("despacho é tudo ou nada", async () => {
  const a = await createOrder(await input(), { source: "PANEL", now })
  const b = await createOrder(await input(), { source: "PANEL", now })
  await applyOrderAction(a.id, "ready", { now })
  await expect(dispatchOrders([a.id, b.id], { now })).rejects.toThrow()
  expect((await listQueue(now)).find((o) => o.id === a.id)?.stage).toBe("READY")
})

describe("acréscimos fora do cardápio", () => {
  test("carne + carne + azeitona num gourmet: 5 + 5 + 3", async () => {
    const carne = await eid("Carne moída")
    const azeitona = await eid("Azeitona")
    const o = await createOrder(
      await input({ chargeDelivery: false, items: [{ productId: await pid("Samurai"), quantity: 1, extraIds: [carne, carne, azeitona] }] }),
      { source: "PANEL", now }
    )
    const samurai = await prisma.product.findFirstOrThrow({ where: { name: "Samurai" } })
    expect(o.subtotal).toBe(samurai.price + 13)
    expect(o.items[0].extras).toEqual(["Carne moída", "Carne moída", "Azeitona"])
  })
  test("canela só vai em doce", async () => {
    const canela = await eid("Canela")
    const doce = await createOrder(await input({ items: [{ productId: await pid("Beijinho"), quantity: 1, extraIds: [canela] }] }), { source: "PANEL", now })
    expect(doce.subtotal).toBe(16)
    await expect(
      createOrder(await input({ items: [{ productId: await pid("Calabresa"), quantity: 1, extraIds: [canela] }] }), { source: "PANEL", now })
    ).rejects.toThrow(ValidationError)
    await expect(
      createOrder(await input({ items: [{ productId: await pid("Beijinho"), quantity: 1, extraIds: [await eid("Bacon")] }] }), { source: "PANEL", now })
    ).rejects.toThrow(ValidationError)
  })
})
