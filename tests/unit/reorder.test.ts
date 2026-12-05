import { expect, test } from "vitest"
import { parseReorder, rebuildCart } from "@/lib/domain/reorder"

const products = [
  { id: 1, name: "Frango c/ Catupiry", price: 17, allowExtras: true },
  { id: 2, name: "Coca-Cola 2 L", price: 15, allowExtras: false },
]
const extras = [{ id: 5, name: "Bacon", price: 4, categorySlug: "salgados", showInLink: true }]

test("lista vazia não é pedido", () => expect(parseReorder("[]")).toBeNull())
test("JSON quebrado", () => expect(parseReorder("x")).toBeNull())
test("linhas válidas voltam (pedido antigo, sem remoções, vira lista vazia)", () =>
  expect(parseReorder(JSON.stringify([{ productId: 1, quantity: 2, extraIds: [5] }]))).toEqual([{ productId: 1, quantity: 2, extraIds: [5], removals: [] }]))
test("linha estragada é ignorada", () =>
  expect(parseReorder(JSON.stringify([{ productId: "a" }, { productId: 2, quantity: 1, extraIds: [] }]))).toEqual([{ productId: 2, quantity: 1, extraIds: [], removals: [] }]))
test("pedir de novo mantém o que o cliente tirou; em bebida descarta", () => {
  const r = rebuildCart(
    [{ productId: 1, quantity: 1, extraIds: [], removals: ["Tomate"] }, { productId: 2, quantity: 1, extraIds: [], removals: ["gelo"] }],
    products,
    extras,
  )
  expect(r.items.map((i) => i.removals)).toEqual([["Tomate"], []])
})

test("preço e nome do cardápio atual; acréscimo sumido sai; produto sumido conta", () => {
  const r = rebuildCart(
    [
      { productId: 1, quantity: 2, extraIds: [5, 7] },
      { productId: 99, quantity: 1, extraIds: [] },
      { productId: 2, quantity: 1, extraIds: [5] },
    ],
    products,
    extras,
  )
  expect(r.skipped).toBe(1)
  expect(r.items).toEqual([
    { id: 1, name: "Frango c/ Catupiry", price: 17, quantity: 2, extras: [{ id: 5, name: "Bacon", price: 4, categorySlug: "salgados", showInLink: true }], removals: [] },
    { id: 2, name: "Coca-Cola 2 L", price: 15, quantity: 1, extras: [], removals: [] },
  ])
})
