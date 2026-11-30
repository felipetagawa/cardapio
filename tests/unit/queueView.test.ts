// tests/unit/queueView.test.ts
import { expect, test } from "vitest"
import { cardFlags, filterAndSort, shouldChime } from "@/app/admin/fila/queueView"
import type { QueueOrder } from "@/lib/orders/types"

const o = (over: Partial<QueueOrder>): QueueOrder => ({
  id: 1, number: 1, stage: "QUEUED", source: "PANEL", createdAt: "2026-10-27T23:00:00.000Z", customerName: null, customerPhone: null,
  pickup: false, address: "Rua A, 1", neighborhood: null, lat: null, lng: null, addressNeedsCheck: false, note: null, paymentMethod: null,
  changeFor: null, paid: false, subtotal: 15, deliveryFee: 5, total: 20, pinned: false, printed: true, altered: false, everChanged: false,
  lastChange: null, items: [{ productId: 1, name: "Bauru", quantity: 1, extraIds: [], extras: [], fryable: true, lineTotal: 15 }], ...over,
})

test("rascunho no topo, fixado antes dos outros, prontos depois", () => {
  const list = [
    o({ id: 1, createdAt: "2026-10-27T22:00:00.000Z" }),
    o({ id: 2, pinned: true, createdAt: "2026-10-27T22:30:00.000Z" }),
    o({ id: 3, stage: "READY", createdAt: "2026-10-27T21:00:00.000Z" }),
    o({ id: 4, stage: "DRAFT", createdAt: "2026-10-27T22:40:00.000Z" }),
  ]
  expect(filterAndSort(list, "all").map((x) => x.id)).toEqual([4, 2, 1, 3])
  expect(filterAndSort(list, "fry").map((x) => x.id)).toEqual([4, 2, 1])
})
test("vermelho a partir de 20 minutos", () => {
  const created = Date.parse("2026-10-27T23:00:00.000Z")
  expect(cardFlags(o({}), created + 19 * 60e3).late).toBe(false)
  expect(cardFlags(o({}), created + 20 * 60e3)).toMatchObject({ minutes: 20, late: true })
})
test("só bebida não tem o que fritar", () => {
  expect(cardFlags(o({ items: [{ productId: 2, name: "Coca-Cola 2 L", quantity: 1, extraIds: [], extras: [], fryable: false, lineTotal: 15 }] }), 0).nothingToFry).toBe(true)
})
test("rascunho mostra o que falta", () => expect(cardFlags(o({ stage: "DRAFT", address: null }), 0).missing).toEqual(["endereço"]))
test("som: pedido novo sim, primeira carga não, rascunho não", () => {
  expect(shouldChime(null, [o({ id: 1 })])).toBe(false)
  expect(shouldChime([o({ id: 1 })], [o({ id: 1 }), o({ id: 2 })])).toBe(true)
  expect(shouldChime([o({ id: 1 })], [o({ id: 1 }), o({ id: 2, stage: "DRAFT" })])).toBe(false)
  expect(shouldChime([o({ id: 1 })], [o({ id: 1, altered: true })])).toBe(true)
})
