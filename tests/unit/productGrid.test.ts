import { expect, test } from "vitest"
import { parseProductGrid } from "@/lib/domain/productGrid"

test("campos ausentes não mudam nada", () => {
  expect(parseProductGrid({})).toEqual({})
})

test("linha e coluna válidas passam, com a linha sem espaços nas pontas", () => {
  expect(parseProductGrid({ gridRow: " Queijo ", gridCol: "2" })).toEqual({ gridRow: "Queijo", gridCol: 2 })
  expect(parseProductGrid({ gridRow: "Carne moída", gridCol: 0 })).toEqual({ gridRow: "Carne moída", gridCol: 0 })
})

test("vazio ou fora da faixa apaga a posição", () => {
  expect(parseProductGrid({ gridRow: "  ", gridCol: "" })).toEqual({ gridRow: null, gridCol: null })
  expect(parseProductGrid({ gridCol: 7 })).toEqual({ gridCol: null })
  expect(parseProductGrid({ gridCol: 1.5 })).toEqual({ gridCol: null })
})
