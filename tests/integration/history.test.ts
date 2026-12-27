import { beforeEach, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { createOrder, applyOrderAction, dispatchOrders } from "@/lib/orders/service"
import { listHistory } from "@/lib/orders/queue"
import { resetOrders } from "./db"
beforeEach(resetOrders)
test("o total soma tudo o que foi vendido, mesmo parado na fila, menos cancelado e rascunho, e separa por dia", async () => {
  const now = new Date("2026-10-27T20:00:00-03:00")
  const productId = (await prisma.product.findFirstOrThrow({ where: { name: "Palmito" } })).id // 16
  const base = { customerName: null, customerPhone: null, address: "Rua A", neighborhood: null, lat: null, lng: null, addressInCity: false, note: null, paymentMethod: null, split: null, changeFor: null, paid: false, items: [{ productId, quantity: 1, extraIds: [] }] }
  const delivered = await createOrder({ ...base, pickup: false }, { source: "PANEL", now })
  await applyOrderAction(delivered.id, "ready", { now }); await dispatchOrders([delivered.id], { now }); await applyOrderAction(delivered.id, "deliver", { now })
  const canceled = await createOrder({ ...base, pickup: true }, { source: "PANEL", now })
  await applyOrderAction(canceled.id, "cancel", { now })
  const queued = { ...base, items: [{ productId, quantity: 2, extraIds: [] }] }
  await createOrder({ ...queued, pickup: true }, { source: "SHORTCUT", now: new Date("2026-10-28T00:30:00-03:00") }) // ainda é o dia 27
  await createOrder({ ...queued, pickup: true }, { source: "SHORTCUT", now: new Date("2026-10-28T20:00:00-03:00") })
  await createOrder({ ...base, pickup: false, address: null }, { source: "PANEL", now }) // rascunho
  const h = await listHistory({ from: new Date("2026-10-27T06:00:00-03:00"), to: new Date("2026-10-29T06:00:00-03:00") })
  expect(h.orders).toHaveLength(5)
  expect(h.days).toEqual([{ day: "2026-10-27", count: 2, total: 53 }, { day: "2026-10-28", count: 1, total: 32 }])
  expect({ count: h.count, total: h.total }).toEqual({ count: 3, total: 85 })
})
