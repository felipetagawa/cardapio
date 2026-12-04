import { expect, test } from "vitest"
import { describeChanges, sameAddress } from "@/lib/domain/changes"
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
test("tirar ingrediente conta como item diferente e aparece no resumo", () => {
  const before = { lines: [{ name: "Pizza", quantity: 1, extras: [] }], address: null, note: null }
  const after = { lines: [{ name: "Pizza", quantity: 1, extras: [], removals: ["Tomate"] }], address: null, note: null }
  expect(describeChanges(before, after)).toMatchObject({ summary: "+1 Pizza (sem tomate), -1 Pizza", itemsChanged: true })
  const both = { lines: [{ name: "Pizza", quantity: 1, extras: ["Bacon"], removals: ["Tomate"] }], address: null, note: null }
  expect(describeChanges(before, both).summary).toBe("+1 Pizza (+ Bacon, sem tomate), -1 Pizza")
})

test("endereço igual com espaço diferente em volta da vírgula não é mudança", () => {
  expect(sameAddress("Rua A,10", "Rua A, 10")).toBe(true)
  expect(sameAddress(" Rua  A ,  10 ", "rua a, 10")).toBe(true)
  expect(sameAddress("Rua A, 10", "Rua A, 11")).toBe(false)
  expect(sameAddress(null, "")).toBe(true)
})
