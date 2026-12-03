import { expect, test } from "vitest"
import { matchesQuery } from "@/lib/domain/search"
test("pedaços de palavra", () => expect(matchesQuery("Frango c/ Catupiry", "fran cat")).toBe(true))
test("todos os pedaços precisam bater", () => expect(matchesQuery("Calabresa c/ Catupiry", "calab muss")).toBe(false))
test("sem acento", () => expect(matchesQuery("Prestígio", "prestigio")).toBe(true))
test("busca vazia acha tudo", () => expect(matchesQuery("Bauru", "  ")).toBe(true))
test("apelido: queijo acha Mussarela", () => expect(matchesQuery("Mussarela", "queijo")).toBe(true))
test("apelido pela metade", () => expect(matchesQuery("Frango c/ Mussarela", "quei")).toBe(true))
test("apelido: refri acha Coca", () => expect(matchesQuery("Coca-Cola 2 L", "refri")).toBe(true))
test("apelido não acha o que não tem", () => expect(matchesQuery("Bauru", "queijo")).toBe(false))

import { productMatches } from "@/lib/domain/search"
const especial = { name: "Especial Frango", description: "Presunto, mussarela, bacon, catupiry, tomate, ovo, azeitona e orégano.", categoryName: "Especiais" }
test("ingrediente na descrição", () => expect(productMatches(especial, "bacon")).toBe(true))
test("ingrediente sem acento", () => expect(productMatches(especial, "OREGANO")).toBe(true))
test("vários termos, nome e descrição", () =>
  expect(productMatches({ name: "Godzila", description: "Frango, catupiry, queijo, bacon e ovo.", categoryName: "Gourmet" }, "frango catupiry")).toBe(true))
test("nome da categoria", () => expect(productMatches({ name: "Coca-Cola 2 L", description: null, categoryName: "Bebidas" }, "BEBIDA")).toBe(true))
test("termo que não existe", () => expect(productMatches(especial, "palmito")).toBe(false))
