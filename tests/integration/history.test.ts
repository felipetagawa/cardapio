import { beforeEach, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { createOrder, applyOrderAction, dispatchOrders } from "@/lib/orders/service"
import { listHistory } from "@/lib/orders/queue"
import { resetOrders } from "./db"
beforeEach(resetOrders)
test("total do período soma só entregues e retirados", async () => {
  const now = new Date("2026-10-27T20:00:00-03:00")
  const productId = (await prisma.product.findFirstOrThrow({ where: { name: "Palmito" } })).id // 16
  const base = { customerName: null, customerPhone: null, address: "Rua A", neighborhood: null, lat: null, lng: null, addressInCity: false, note: null, paymentMethod: null, changeFor: null, paid: false, items: [{ productId, quantity: 1, extraIds: [] }] }
  const delivered = await createOrder({ ...base, pickup: false }, { source: "PANEL", now })
  await applyOrderAction(delivered.id, "ready", { now }); await dispatchOrders([delivered.id], { now }); await applyOrderAction(delivered.id, "deliver", { now })
  const canceled = await createOrder({ ...base, pickup: true }, { source: "PANEL", now })
  await applyOrderAction(canceled.id, "cancel", { now })
  const h = await listHistory({ from: new Date("2026-10-27T06:00:00-03:00"), to: new Date("2026-10-28T06:00:00-03:00") })
  expect({ count: h.count, total: h.total }).toEqual({ count: 2, total: 21 })
})
