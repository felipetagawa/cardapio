import { describe, expect, test } from "vitest"
import { snapshotOfOrder } from "@/lib/orders/snapshot"

describe("snapshotOfOrder", () => {
  test("monta as linhas com nome, quantidade e acréscimos de cada item", () => {
    const snap = snapshotOfOrder({
      address: "Rua das Flores, 123",
      note: "sem cebola",
      items: [
        { productId: 1, name: "Coxinha", quantity: 2, extraIds: [], extras: [], extraPrices: [], removals: [], fryable: true, lineTotal: 10 },
        { productId: 2, name: "Pastel", quantity: 1, extraIds: [5], extras: ["Queijo"], extraPrices: [5], removals: [], fryable: true, lineTotal: 12 },
      ],
    })
    expect(snap).toEqual({
      lines: [
        { name: "Coxinha", quantity: 2, extras: [], removals: [] },
        { name: "Pastel", quantity: 1, extras: ["Queijo"], removals: [] },
      ],
      address: "Rua das Flores, 123",
      note: "sem cebola",
    })
  })
})
