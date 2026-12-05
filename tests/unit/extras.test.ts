import { describe, expect, it } from "vitest"
import { byName, extrasFor, groupExtraNames, MAX_SAME_EXTRA } from "@/lib/domain/extras"

const extras = [
  { id: 1, categorySlug: "salgados", name: "Mussarela" },
  { id: 2, categorySlug: "salgados", name: "Carne moída" },
  { id: 3, categorySlug: "doce", name: "Canela" },
]

describe("extrasFor", () => {
  it("salgado usa a lista dos salgados", () => {
    expect(extrasFor({ categorySlug: "salgados", allowExtras: true }, extras).map((e) => e.id)).toEqual([1, 2])
  })
  it("especial e gourmet, sem lista própria, usam a dos salgados", () => {
    expect(extrasFor({ categorySlug: "gourmet", allowExtras: true }, extras).map((e) => e.id)).toEqual([1, 2])
  })
  it("doce usa só a própria lista, mesmo sem aceitar acréscimo de salgado", () => {
    expect(extrasFor({ categorySlug: "doce", allowExtras: false }, extras).map((e) => e.id)).toEqual([3])
  })
  it("bebida não tem acréscimo", () => {
    expect(extrasFor({ categorySlug: "bebidas", allowExtras: false }, extras)).toEqual([])
  })
})

describe("groupExtraNames", () => {
  it("junta os repetidos na ordem em que apareceram", () => {
    expect(groupExtraNames(["Carne moída", "Azeitona", "Carne moída"])).toEqual(["2x Carne moída", "Azeitona"])
  })
  it("sem repetição fica igual", () => {
    expect(groupExtraNames(["Ovo", "Bacon"])).toEqual(["Ovo", "Bacon"])
  })
  it("limite de repetição é maior que 1", () => {
    expect(MAX_SAME_EXTRA).toBeGreaterThan(1)
  })
})

describe("byName", () => {
  it("ordem alfabética sem ligar para acento", () => {
    const names = ["Ovo", "Orégano", "Azeitona", "Carne moída", "Calabresa", "Catupiry", "Carne desfiada"]
    expect(byName(names.map((name) => ({ name }))).map((e) => e.name)).toEqual([
      "Azeitona", "Calabresa", "Carne desfiada", "Carne moída", "Catupiry", "Orégano", "Ovo",
    ])
  })
})
