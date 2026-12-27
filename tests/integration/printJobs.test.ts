import { beforeEach, describe, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { applyOrderAction, createOrder, dispatchOrders, updateOrder } from "@/lib/orders/service"
import { orderInclude } from "@/lib/orders/queue"
import { snapshotOfRow } from "@/lib/orders/snapshot"
import { closeJob, followUpAfterPrint } from "@/lib/printing/jobs"
import { resetOrders, resetPrinting } from "./db"

const now = new Date("2026-10-27T20:00:00-03:00")
const later = (s: number) => new Date(now.getTime() + s * 1000)
const pid = async (name: string) => (await prisma.product.findFirstOrThrow({ where: { name } })).id
const input = async (over: object = {}) => ({
  customerName: "Ana", customerPhone: null, pickup: false, address: "Rua A, 10", neighborhood: "Centro",
  lat: -21.05, lng: -49.69, addressInCity: true, note: null, paymentMethod: "PIX" as const, split: null, changeFor: null, paid: false,
  items: [{ productId: await pid("Calabresa"), quantity: 1, extraIds: [] }], ...over,
})
const twoCalabresas = async () => input({ items: [{ productId: await pid("Calabresa"), quantity: 2, extraIds: [] }] })
const noAddress = { address: null, lat: null, lng: null }

const withStation = () => prisma.printStation.create({ data: { tokenHash: "x" } })
const autoPrintOff = () => prisma.storeSetting.create({ data: { id: 1, autoPrint: false } })
const jobsOf = (orderId: number) => prisma.printJob.findMany({ where: { orderId }, orderBy: { id: "asc" } })
const kinds = async (orderId: number) => (await jobsOf(orderId)).map((j) => [j.kind, j.status])
const openOf = (orderId: number) => prisma.printJob.findUniqueOrThrow({ where: { openOrderId: orderId } })
const rowOf = (orderId: number) => prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude })

// O trabalho aberto sai da impressora com a versão atual do pedido no papel.
async function markPrinted(orderId: number) {
  const job = await openOf(orderId)
  await closeJob(prisma, job.id, "PRINTED", now)
  await prisma.printJob.update({ where: { id: job.id }, data: { snapshot: snapshotOfRow(await rowOf(orderId)) } })
}

// A estação pegou o trabalho aberto e está imprimindo a versão atual.
async function markPrinting(orderId: number) {
  const job = await openOf(orderId)
  await prisma.printJob.update({
    where: { id: job.id },
    data: { status: "PRINTING", claimedAt: now, leaseUntil: later(90), snapshot: snapshotOfRow(await rowOf(orderId)) },
  })
  return job.id
}

// A estação confirmou o papel: fecha como impresso e cria o que faltar (devolve o tipo criado).
function confirmPrinted(jobId: number) {
  return prisma.$transaction(async (tx) => {
    await closeJob(tx, jobId, "PRINTED", now)
    return followUpAfterPrint(tx, await tx.printJob.findUniqueOrThrow({ where: { id: jobId } }), now)
  })
}

beforeEach(async () => {
  await resetOrders()
  await resetPrinting()
})

describe("sem estação pareada", () => {
  test("sem estação pareada, pedido novo não cria trabalho", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    expect(o.print).toBeNull()
    await updateOrder(o.id, await twoCalabresas(), { now })
    expect((await applyOrderAction(o.id, "cancel", { now })).print).toBeNull()
    expect(await prisma.printJob.count()).toBe(0)
  })
  test("sem estação, Imprimir cria trabalho manual esperando", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    const p = await applyOrderAction(o.id, "reprint", { now })
    expect(p.print).toMatchObject({ status: "PENDING", kind: "NEW", manual: true })
    expect(p.printed).toBe(false)
  })
  test("Já saiu sem trabalho guarda o papel; Imprimir depois faz 2ª via", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    const p = await applyOrderAction(o.id, "printed", { now })
    expect(p).toMatchObject({ printed: true, print: { status: "PRINTED", kind: "NEW", manual: true } })
    expect((await jobsOf(o.id))[0]).toMatchObject({ openOrderId: null, doneAt: now, snapshot: snapshotOfRow(await rowOf(o.id)) })
    expect((await applyOrderAction(o.id, "reprint", { now })).print).toMatchObject({ status: "PENDING", kind: "COPY", manual: true })
  })
  test("segundo Imprimir com trabalho esperando não cria outro", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "reprint", { now })
    const p = await applyOrderAction(o.id, "reprint", { now: later(5) })
    expect(p.print).toMatchObject({ status: "PENDING", kind: "NEW", manual: true })
    expect(await jobsOf(o.id)).toMatchObject([{ status: "PENDING", notBefore: now }])
  })
  test("sem estação, cancelar pedido com papel não cria CANCELADO", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "printed", { now })
    const c = await applyOrderAction(o.id, "cancel", { now })
    expect(c.print).toMatchObject({ status: "PRINTED", kind: "NEW" })
    expect(await kinds(o.id)).toEqual([["NEW", "PRINTED"]])
  })
})

describe("trabalho automático", () => {
  test("com estação, pedido completo cria trabalho NEW esperando", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    expect(o.print).toEqual({ status: "PENDING", kind: "NEW", manual: false, reason: null })
    expect(await jobsOf(o.id)).toMatchObject([{ openOrderId: o.id, businessDay: "2026-10-27", notBefore: now, attempts: 0 }])
  })
  test("rascunho não imprime; ao completar, cria NEW", async () => {
    await withStation()
    const d = await createOrder(await input(noAddress), { source: "PANEL", now })
    expect(d.print).toBeNull()
    const u = await updateOrder(d.id, await input(), { now })
    expect(u).toMatchObject({ stage: "QUEUED", print: { status: "PENDING", kind: "NEW", manual: false } })
  })
  test("com Imprimir sozinho desligado, pedido novo não cria trabalho", async () => {
    await withStation()
    await autoPrintOff()
    const o = await createOrder(await input(), { source: "PANEL", now })
    expect(o.print).toBeNull()
    expect(await prisma.printJob.count()).toBe(0)
  })
})

describe("mudanças no pedido", () => {
  test("pedido impresso que ganha item cria ALTERADO", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    await markPrinted(o.id)
    const u = await updateOrder(o.id, await twoCalabresas(), { now })
    expect(u.print).toMatchObject({ status: "PENDING", kind: "CHANGED", manual: false })
    expect(await kinds(o.id)).toEqual([["NEW", "PRINTED"], ["CHANGED", "PENDING"]])
  })
  test("mudança com trabalho esperando não cria outro", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    await updateOrder(o.id, await twoCalabresas(), { now })
    expect(await kinds(o.id)).toEqual([["NEW", "PENDING"]])
  })
  test("2ª via esperando vira ALTERADO quando o pedido muda", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    await markPrinted(o.id)
    await applyOrderAction(o.id, "reprint", { now })
    await updateOrder(o.id, await input({ note: "sem cebola" }), { now })
    expect(await kinds(o.id)).toEqual([["NEW", "PRINTED"], ["CHANGED", "PENDING"]])
  })
  test("conferir de pedido impresso que muda volta a esperar como ALTERADO, do zero", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    await markPrinted(o.id)
    await applyOrderAction(o.id, "reprint", { now })
    await prisma.printJob.update({
      where: { openOrderId: o.id },
      data: { status: "CHECK", attempts: 2, reason: "sem confirmação da impressora", stationId: "s1", claimedAt: now, leaseUntil: later(90) },
    })
    const u = await updateOrder(o.id, await twoCalabresas(), { now: later(120) })
    expect(u.print).toEqual({ status: "PENDING", kind: "CHANGED", manual: true, reason: null })
    expect(await jobsOf(o.id)).toMatchObject([
      { kind: "NEW", status: "PRINTED" },
      { kind: "CHANGED", status: "PENDING", attempts: 0, notBefore: later(120), stationId: null, claimedAt: null, leaseUntil: null },
    ])
  })
})

describe("etapas", () => {
  test("pronto descarta NEW esperando, mas mantém o manual", async () => {
    await withStation()
    const auto = await createOrder(await input(), { source: "PANEL", now })
    await autoPrintOff()
    const manual = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(manual.id, "reprint", { now })
    expect((await applyOrderAction(auto.id, "ready", { now })).print).toBeNull()
    expect((await applyOrderAction(manual.id, "ready", { now })).print).toMatchObject({ status: "PENDING", kind: "NEW", manual: true })
    expect(await jobsOf(auto.id)).toMatchObject([{ status: "DISCARDED", reason: "pedido já pronto", openOrderId: null, doneAt: now }])
  })
  test("saída descarta conferir automático; imprimindo não é mexido", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    const jobId = await markPrinting(o.id)
    await applyOrderAction(o.id, "ready", { now })
    expect(await kinds(o.id)).toEqual([["NEW", "PRINTING"]])
    await prisma.printJob.update({ where: { id: jobId }, data: { status: "CHECK" } })
    const [out] = await dispatchOrders([o.id], { now })
    expect(out.print).toBeNull()
    expect(await jobsOf(o.id)).toMatchObject([{ status: "DISCARDED", reason: "pedido já pronto", openOrderId: null }])
  })
  test("cancelar pedido impresso cria CANCELADO; sem papel, só descarta", async () => {
    await withStation()
    const printed = await createOrder(await input(), { source: "PANEL", now })
    await markPrinted(printed.id)
    const waiting = await createOrder(await input(), { source: "PANEL", now })
    expect((await applyOrderAction(printed.id, "cancel", { now })).print).toMatchObject({ status: "PENDING", kind: "CANCELED", manual: false })
    expect((await applyOrderAction(waiting.id, "cancel", { now })).print).toBeNull()
    expect(await kinds(waiting.id)).toEqual([["NEW", "DISCARDED"]])
  })
  test("entregue descarta trabalhos abertos", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    await markPrinted(o.id)
    await applyOrderAction(o.id, "ready", { now })
    await dispatchOrders([o.id], { now })
    expect((await applyOrderAction(o.id, "reprint", { now })).print).toMatchObject({ status: "PENDING", kind: "COPY", manual: true })
    const d = await applyOrderAction(o.id, "deliver", { now })
    expect(d.print).toMatchObject({ status: "PRINTED", kind: "NEW" })
    expect(await jobsOf(o.id)).toMatchObject([{ status: "PRINTED" }, { kind: "COPY", status: "DISCARDED", reason: "pedido encerrado" }])
  })
})

describe("botões do cartão", () => {
  test("Já saiu fecha CHECK como impresso", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    await prisma.printJob.update({ where: { openOrderId: o.id }, data: { status: "CHECK", reason: "sem confirmação da impressora" } })
    const p = await applyOrderAction(o.id, "printed", { now })
    expect(p).toMatchObject({ printed: true, print: { status: "PRINTED", kind: "NEW" } })
    expect(await jobsOf(o.id)).toMatchObject([{ openOrderId: null, doneAt: now, snapshot: snapshotOfRow(await rowOf(o.id)) }])
  })
  test("Já saiu depois de um trabalho descartado guarda o papel; item novo cria ALTERADO", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "ready", { now })
    expect(await kinds(o.id)).toEqual([["NEW", "DISCARDED"]])
    expect((await applyOrderAction(o.id, "printed", { now })).print).toMatchObject({ status: "PRINTED", kind: "NEW", manual: true })
    const u = await updateOrder(o.id, await twoCalabresas(), { now })
    expect(u).toMatchObject({ stage: "QUEUED", print: { status: "PENDING", kind: "CHANGED", manual: false } })
    expect(await kinds(o.id)).toEqual([["NEW", "DISCARDED"], ["NEW", "PRINTED"], ["CHANGED", "PENDING"]])
  })
  test("Imprimir num FAILED volta para esperando com zero tentativas", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    await prisma.printJob.update({ where: { openOrderId: o.id }, data: { status: "FAILED", attempts: 3, reason: "erro na impressora" } })
    const p = await applyOrderAction(o.id, "reprint", { now: later(60) })
    expect(p.print).toEqual({ status: "PENDING", kind: "NEW", manual: true, reason: null })
    expect(await jobsOf(o.id)).toMatchObject([{ attempts: 0, notBefore: later(60), openOrderId: o.id }])
  })
})

test("fechar com a etapa lida não mexe num trabalho que a estação acabou de pegar", async () => {
  await withStation()
  const o = await createOrder(await input(), { source: "PANEL", now })
  const job = await openOf(o.id)
  await markPrinting(o.id)
  expect(await closeJob(prisma, job.id, "DISCARDED", now, "pedido já pronto", "PENDING")).toBe(false)
  expect(await jobsOf(o.id)).toMatchObject([{ status: "PRINTING", openOrderId: o.id, reason: null }])
  expect(await closeJob(prisma, job.id, "PRINTED", now, undefined, "PRINTING")).toBe(true)
  expect(await jobsOf(o.id)).toMatchObject([{ status: "PRINTED", openOrderId: null }])
})

test("banco recusa dois trabalhos abertos para o mesmo pedido", async () => {
  await withStation()
  const o = await createOrder(await input(), { source: "PANEL", now })
  await expect(
    prisma.printJob.create({ data: { orderId: o.id, openOrderId: o.id, businessDay: o.businessDay, kind: "COPY" } })
  ).rejects.toMatchObject({ code: "P2002" })
})

describe("mudança durante a impressão é resolvida na confirmação", () => {
  test("item novo enquanto imprime: um ALTERADO depois do papel", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    const jobId = await markPrinting(o.id)
    await updateOrder(o.id, await twoCalabresas(), { now })
    expect(await kinds(o.id)).toEqual([["NEW", "PRINTING"]])
    expect(await confirmPrinted(jobId)).toBe("CHANGED")
    expect(await kinds(o.id)).toEqual([["NEW", "PRINTED"], ["CHANGED", "PENDING"]])
    const again = await prisma.$transaction(async (tx) =>
      followUpAfterPrint(tx, await tx.printJob.findUniqueOrThrow({ where: { id: jobId } }), now)
    )
    expect(again).toBeNull()
    expect(await prisma.printJob.count({ where: { orderId: o.id } })).toBe(2)
  })
  test("cancelado enquanto imprime: um CANCELADO depois do papel", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    const jobId = await markPrinting(o.id)
    await applyOrderAction(o.id, "cancel", { now })
    expect(await kinds(o.id)).toEqual([["NEW", "PRINTING"]])
    expect(await confirmPrinted(jobId)).toBe("CANCELED")
    expect(await kinds(o.id)).toEqual([["NEW", "PRINTED"], ["CANCELED", "PENDING"]])
  })
  test("sem mudança, a confirmação não cria nada", async () => {
    await withStation()
    const o = await createOrder(await input(), { source: "PANEL", now })
    expect(await confirmPrinted(await markPrinting(o.id))).toBeNull()
    expect(await kinds(o.id)).toEqual([["NEW", "PRINTED"]])
  })
})
