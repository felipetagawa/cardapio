import { expect, test } from "vitest"
import { addressSummary, parseSavedCustomer, type SavedCustomer } from "@/lib/domain/customerProfile"

const ana: SavedCustomer = {
  name: "Ana", phone: "(17) 99999-0000", street: "Rua Sete de Setembro", number: "120", complement: "casa 2",
  neighborhood: "Centro", reference: "portão azul", place: null, paymentMethod: "PIX",
}
test("JSON quebrado vira null", () => expect(parseSavedCustomer("{")).toBeNull())
test("nada guardado vira null", () => expect(parseSavedCustomer(null)).toBeNull())
test("sem rua não serve", () => expect(parseSavedCustomer(JSON.stringify({ name: "Ana" }))).toBeNull())
test("sem nome não serve", () => expect(parseSavedCustomer(JSON.stringify({ street: "Rua A" }))).toBeNull())
test("perfil completo volta igual", () => expect(parseSavedCustomer(JSON.stringify(ana))).toEqual(ana))
test("campos faltando viram vazio", () =>
  expect(parseSavedCustomer(JSON.stringify({ name: "Ana", street: "Rua A", paymentMethod: "BITCOIN" }))).toEqual({
    name: "Ana", phone: "", street: "Rua A", number: "", complement: "", neighborhood: "", reference: "", place: null, paymentMethod: null,
  }))
test("resumo do endereço", () => {
  expect(addressSummary(ana)).toBe("Rua Sete de Setembro, 120, casa 2 - Centro")
  expect(addressSummary({ ...ana, complement: "", neighborhood: "" })).toBe("Rua Sete de Setembro, 120")
})
