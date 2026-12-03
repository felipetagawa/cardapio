import { expect, test } from "vitest"
import type { CatalogProduct } from "@/lib/catalog"
import { buildMenu, versionLabel } from "@/lib/domain/menuLayout"

let nextId = 1
const p = (over: Partial<CatalogProduct>): CatalogProduct => ({
  id: nextId++, name: "x", price: 10, description: null, image: null,
  categorySlug: "salgados", categoryName: "Salgados", allowExtras: true, ingredients: [], gridRow: null, gridCol: null, ...over,
})
const fixture: CatalogProduct[] = [
  p({ name: "Coca-Cola 2 L", categorySlug: "bebidas", categoryName: "Bebidas", allowExtras: false }),
  p({ name: "Carne moída c/ Catupiry", gridRow: "Carne moída", gridCol: 3 }),
  p({ name: "Carne moída", gridRow: "Carne moída", gridCol: 0 }),
  p({ name: "Carne moída c/ Cheddar", gridRow: "Carne moída", gridCol: 2 }),
  p({ name: "Carne moída c/ Mussarela", gridRow: "Carne moída", gridCol: 1 }),
  p({ name: "Frango", gridRow: "Frango", gridCol: 0 }),
  p({ name: "Frango c/ Catupiry", gridRow: "Frango", gridCol: 3 }),
  p({ name: "Pastel avulso" }),
  p({ name: "Godzila", categorySlug: "gourmet", categoryName: "Gourmet", description: "Frango, catupiry, queijo, bacon e ovo." }),
]

test("salgados primeiro, bebidas no fim", () => {
  const m = buildMenu(fixture, "")
  expect(m.map((s) => s.slug)).toEqual(["salgados", "gourmet", "bebidas"])
})
test("um cartão por recheio, versões em ordem de coluna", () => {
  const card = buildMenu(fixture, "")[0].cards.find((c) => c.row === "Carne moída")!
  expect(card.items.map((i) => i.gridCol)).toEqual([0, 1, 2, 3])
})
test("salgado sem grade não some", () => {
  expect(buildMenu(fixture, "")[0].items.map((i) => i.name)).toEqual(["Pastel avulso"])
})
test("busca mostra só as versões que batem", () => {
  const m = buildMenu(fixture, "catupiry")
  const frango = m[0].cards.find((c) => c.row === "Frango")!
  expect(frango.items.map((i) => i.gridCol)).toEqual([3])
  expect(m.find((s) => s.slug === "gourmet")!.items.map((i) => i.name)).toEqual(["Godzila"])
})
test("nada encontrado", () => expect(buildMenu(fixture, "xyzzy")).toEqual([]))
test("rótulos das versões", () => {
  expect(versionLabel(p({ name: "Frango c/ Catupiry", gridRow: "Frango", gridCol: 3 }))).toBe("com Catupiry")
  expect(versionLabel(p({ name: "Frango", gridRow: "Frango", gridCol: 0 }))).toBe("Puro")
  expect(versionLabel(p({ name: "Pizza", gridRow: "Queijo", gridCol: 1 }))).toBe("Pizza")
  expect(versionLabel(p({ name: "Mussarela", gridRow: "Queijo", gridCol: 0 }))).toBe("Mussarela")
})
