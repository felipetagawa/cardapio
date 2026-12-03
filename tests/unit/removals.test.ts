import { expect, test } from "vitest"
import { ingredientsFromDescription, normalizeRemovals, removalsKey, removalsLabel } from "@/lib/domain/removals"

test("ingredientes da descrição dos especiais", () => {
  expect(ingredientsFromDescription("Presunto, mussarela, bacon, catupiry, tomate, ovo, azeitona e orégano.")).toEqual([
    "Presunto", "Mussarela", "Bacon", "Catupiry", "Tomate", "Ovo", "Azeitona", "Orégano",
  ])
})
test("ingrediente com duas palavras e último com 'e'", () => {
  expect(ingredientsFromDescription("Calabresa, carne moída, queijo, tomate e ovo.")).toEqual([
    "Calabresa", "Carne moída", "Queijo", "Tomate", "Ovo",
  ])
})
test("descrição sem 'e' no fim e com espaços sobrando", () => {
  expect(ingredientsFromDescription("  Frango ,  catupiry  ")).toEqual(["Frango", "Catupiry"])
})
test("sem descrição", () => {
  expect(ingredientsFromDescription(null)).toEqual([])
  expect(ingredientsFromDescription("   ")).toEqual([])
})
test("normaliza: tira espaços, vazios e repetidos, corta em 40 letras", () => {
  expect(normalizeRemovals([" tomate ", "Tomate", "", "x".repeat(50)])).toEqual(["tomate", "x".repeat(40)])
})
test("no máximo 8 remoções; lixo vira lista vazia", () => {
  expect(normalizeRemovals(Array.from({ length: 12 }, (_, i) => `item ${i}`))).toHaveLength(8)
  expect(normalizeRemovals(undefined)).toEqual([])
  expect(normalizeRemovals("tomate")).toEqual([])
  expect(normalizeRemovals([1, null, "cebola"])).toEqual(["cebola"])
})
test("a chave não liga para ordem nem maiúscula", () => {
  expect(removalsKey(["Tomate", "cebola"])).toBe(removalsKey(["cebola", "tomate"]))
  expect(removalsKey([])).toBe("")
})
test("texto 'Sem …'", () => {
  expect(removalsLabel(["Tomate", "cebola"])).toBe("Sem tomate, sem cebola")
  expect(removalsLabel([])).toBe("")
})

import { parseIngredients } from "@/lib/domain/removals"
test("campo Ingredientes do editor: vírgulas, maiúscula, repetidos; sem o campo não mexe", () => {
  expect(parseIngredients(" presunto, Mussarela ,, tomate, Tomate ")).toEqual(["Presunto", "Mussarela", "Tomate"])
  expect(parseIngredients(["cebola", 3, " ovo "])).toEqual(["Cebola", "Ovo"])
  expect(parseIngredients("")).toEqual([])
  expect(parseIngredients(undefined)).toBeUndefined()
})
