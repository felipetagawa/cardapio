import { expect, test } from "vitest"
import { parseOrderInput } from "@/lib/orders/input"
import { ValidationError } from "@/lib/orders/types"
const ok = { pickup: false, items: [{ productId: 1, quantity: 2, extraIds: [] }] }
test("aceita o mínimo e preenche nulos", () => expect(parseOrderInput(ok)).toMatchObject({ customerName: null, address: null, paymentMethod: null, paid: false, addressInCity: false }))
test("apara textos e normaliza telefone", () => expect(parseOrderInput({ ...ok, customerName: "  Ana ", customerPhone: "(17) 99749-6112" })).toMatchObject({ customerName: "Ana", customerPhone: "5517997496112" }))
test.each([0, 51, 1.5])("quantidade %s é recusada", (quantity) => expect(() => parseOrderInput({ ...ok, items: [{ productId: 1, quantity, extraIds: [] }] })).toThrow(ValidationError))
test("pagamento desconhecido é recusado", () => expect(() => parseOrderInput({ ...ok, paymentMethod: "BOLETO" })).toThrow(ValidationError))
test("itens que não são lista são recusados", () => expect(() => parseOrderInput({ pickup: false, items: "x" })).toThrow(ValidationError))
