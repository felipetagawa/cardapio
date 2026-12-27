import { expect, test } from "vitest"
import { parseOrderInput } from "@/lib/orders/input"
import { ValidationError } from "@/lib/orders/types"
const ok = { pickup: false, items: [{ productId: 1, quantity: 2, extraIds: [] }] }
test("aceita o mínimo e preenche nulos", () => expect(parseOrderInput(ok)).toMatchObject({ customerName: null, address: null, paymentMethod: null, paid: false, addressInCity: false }))
test("apara textos e normaliza telefone", () => expect(parseOrderInput({ ...ok, customerName: "  Ana ", customerPhone: "(17) 99749-6112" })).toMatchObject({ customerName: "Ana", customerPhone: "5517997496112" }))
test.each([0, 51, 1.5])("quantidade %s é recusada", (quantity) => expect(() => parseOrderInput({ ...ok, items: [{ productId: 1, quantity, extraIds: [] }] })).toThrow(ValidationError))
test("pagamento desconhecido é recusado", () => expect(() => parseOrderInput({ ...ok, paymentMethod: "BOLETO" })).toThrow(ValidationError))
test("itens que não são lista são recusados", () => expect(() => parseOrderInput({ pickup: false, items: "x" })).toThrow(ValidationError))
test("acréscimo repetido (carne + carne) passa até 3 do mesmo", () => {
  expect(parseOrderInput({ ...ok, items: [{ productId: 1, quantity: 1, extraIds: [3, 3, 5] }] }).items[0].extraIds).toEqual([3, 3, 5])
  expect(() => parseOrderInput({ ...ok, items: [{ productId: 1, quantity: 1, extraIds: [3, 3, 3, 3] }] })).toThrow("Acréscimo inválido")
})
test("mais de 10 acréscimos num pastel é recusado; 10 diferentes passam", () => {
  const ten = Array.from({ length: 10 }, (_, i) => i + 1)
  expect(parseOrderInput({ ...ok, items: [{ productId: 1, quantity: 1, extraIds: ten }] }).items[0].extraIds).toEqual(ten)
  expect(() => parseOrderInput({ ...ok, items: [{ productId: 1, quantity: 1, extraIds: [...ten, 11] }] })).toThrow("Acréscimo inválido")
})
test("remoções: limpa e guarda; sem o campo, lista vazia; formato errado é recusado", () => {
  expect(parseOrderInput({ ...ok, items: [{ productId: 1, quantity: 1, extraIds: [], removals: [" Tomate ", "tomate", "cebola"] }] }).items[0].removals).toEqual(["Tomate", "cebola"])
  expect(parseOrderInput(ok).items[0].removals).toEqual([])
  expect(() => parseOrderInput({ ...ok, items: [{ productId: 1, quantity: 1, extraIds: [], removals: "tomate" }] })).toThrow("Ingrediente para tirar inválido")
})
test("taxa: sim/não do painel; sem o campo (ou lixo) fica sem escolha", () => {
  expect(parseOrderInput({ ...ok, chargeDelivery: true }).chargeDelivery).toBe(true)
  expect(parseOrderInput({ ...ok, chargeDelivery: false }).chargeDelivery).toBe(false)
  expect(parseOrderInput(ok).chargeDelivery).toBeUndefined()
  expect(parseOrderInput({ ...ok, chargeDelivery: "sim" }).chargeDelivery).toBeUndefined()
})

test("duas formas: a segunda precisa ser outra e ter valor", () => {
  const body = (split: unknown, paymentMethod: string | null = "DINHEIRO") => ({ items: [{ productId: 1, quantity: 1 }], paymentMethod, split })
  expect(parseOrderInput(body({ method: "PIX", amount: 20 })).split).toEqual({ method: "PIX", amount: 20 })
  expect(parseOrderInput(body(undefined)).split).toBeNull()
  expect(() => parseOrderInput(body({ method: "PIX", amount: 0 }))).toThrow("Escreva quanto vai ser em Pix")
  expect(() => parseOrderInput(body({ method: "DINHEIRO", amount: 20 }))).toThrow("Forma de pagamento inválida")
  expect(() => parseOrderInput(body({ method: "PIX", amount: 20 }, null))).toThrow("Forma de pagamento inválida")
})
