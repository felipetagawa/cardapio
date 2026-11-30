import { describe, expect, test } from "vitest"
import { priceOrder, changeToBring } from "@/lib/domain/pricing"
import { formatBRL } from "@/lib/domain/format"

describe("priceOrder", () => {
  test("cobra R$ 5 abaixo de R$ 30", () => {
    expect(priceOrder([{ unitPrice: 15, extrasPrice: 0, quantity: 1 }], false)).toEqual({ subtotal: 15, deliveryFee: 5, total: 20 })
  })
  test("entrega grátis a partir de R$ 30", () => {
    expect(priceOrder([{ unitPrice: 15, extrasPrice: 0, quantity: 2 }], false)).toEqual({ subtotal: 30, deliveryFee: 0, total: 30 })
  })
  test("retirada não paga entrega", () => {
    expect(priceOrder([{ unitPrice: 15, extrasPrice: 0, quantity: 1 }], true)).toEqual({ subtotal: 15, deliveryFee: 0, total: 15 })
  })
  test("pedido vazio não paga entrega", () => {
    expect(priceOrder([], false)).toEqual({ subtotal: 0, deliveryFee: 0, total: 0 })
  })
  test("acréscimos somam por unidade, sem erro de centavos", () => {
    expect(priceOrder([{ unitPrice: 0.1, extrasPrice: 0.2, quantity: 3 }], false)).toEqual({ subtotal: 0.9, deliveryFee: 5, total: 5.9 })
  })
})

describe("changeToBring", () => {
  test("troco de 50 num pedido de 20", () => expect(changeToBring(20, 50)).toBe(30))
  test("sem troco informado", () => expect(changeToBring(20, null)).toBeNull())
  test("nota menor que o total é ignorada", () => expect(changeToBring(20, 10)).toBeNull())
})

test("formatBRL", () => {
  expect(formatBRL(34)).toBe("R$ 34,00")
  expect(formatBRL(5.9)).toBe("R$ 5,90")
})
