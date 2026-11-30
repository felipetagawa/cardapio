import { expect, test } from "vitest"
import { describeChanges } from "@/lib/domain/changes"
const base = { lines: [{ name: "Carne moída", quantity: 1, extras: [] }], address: "Rua A, 1", note: null }

test("mais uma unidade", () => {
  expect(describeChanges(base, { ...base, lines: [{ name: "Carne moída", quantity: 2, extras: [] }] }))
    .toEqual({ summary: "+1 Carne moída", itemsChanged: true, reprint: true })
})
test("trocar acréscimo conta como item diferente", () => {
  const after = { ...base, lines: [{ name: "Carne moída", quantity: 1, extras: ["Bacon"] }] }
  expect(describeChanges(base, after).summary).toBe("+1 Carne moída (+ Bacon), -1 Carne moída")
})
test("endereço e observação reimprimem sem mexer nos itens", () => {
  expect(describeChanges(base, { ...base, address: "Rua B, 2", note: "sem cebola" }))
    .toEqual({ summary: "Endereço alterado, Obs.: sem cebola", itemsChanged: false, reprint: true })
})
test("nada mudou", () => expect(describeChanges(base, base)).toEqual({ summary: "", itemsChanged: false, reprint: false }))
