import { expect, test } from "vitest"
import { fitWithin, limitPrints, MAX_PRINTS, PRINT_MAX_SIDE } from "@/app/admin/pedido/printImages"

test("reduz pelo lado maior, sem aumentar imagem pequena", () => {
  expect(PRINT_MAX_SIDE).toBe(1600)
  expect(fitWithin(1170, 2532)).toEqual({ width: 739, height: 1600 })
  expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200 })
  expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
  expect(fitWithin(0, 0)).toEqual({ width: 0, height: 0 })
})

test("mais que 3 prints: usa os 3 primeiros e avisa", () => {
  const files = ["a", "b", "c", "d", "e"]
  expect(MAX_PRINTS).toBe(3)
  expect(limitPrints(files)).toEqual({ use: ["a", "b", "c"], dropped: 2 })
  expect(limitPrints(["a"])).toEqual({ use: ["a"], dropped: 0 })
})
