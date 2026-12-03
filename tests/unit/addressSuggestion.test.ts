import { expect, test } from "vitest"
import { applySuggestion, shouldKeepPlace } from "@/lib/maps/suggestion"
import type { ParsedAddress } from "@/lib/maps/parsePlace"

const suggestion = (over: Partial<ParsedAddress> = {}): ParsedAddress => ({
  formattedAddress: "R. Sete de Setembro, 100 - Centro, José Bonifácio - SP",
  neighborhood: "Centro",
  lat: -21.05,
  lng: -49.69,
  inCity: true,
  route: "Rua Sete de Setembro",
  streetNumber: "100",
  ...over,
})
const empty = { street: "Rua Sete", number: "", neighborhood: "" }

test("escolher a sugestão preenche rua, número e bairro", () => {
  expect(applySuggestion(empty, suggestion())).toEqual({ street: "Rua Sete de Setembro", number: "100", neighborhood: "Centro" })
})
test("número e bairro já digitados ficam", () => {
  expect(applySuggestion({ street: "x", number: "12", neighborhood: "Vila" }, suggestion())).toEqual({ street: "Rua Sete de Setembro", number: "12", neighborhood: "Vila" })
})
test("sem rua na sugestão, usa o endereço inteiro", () => {
  expect(applySuggestion(empty, suggestion({ route: null, streetNumber: null })).street).toBe("R. Sete de Setembro, 100 - Centro, José Bonifácio - SP")
})
test("outro número depois de sugestão com número perde o ponto", () => {
  expect(shouldKeepPlace(suggestion(), "120")).toBe(false)
  expect(shouldKeepPlace(suggestion(), " 100 ")).toBe(true)
})
test("número digitado depois de sugestão sem número mantém o ponto", () => {
  expect(shouldKeepPlace(suggestion({ streetNumber: null }), "120")).toBe(true)
})

import { clearSuggestion } from "@/lib/maps/suggestion"
test("limpar a rua tira o número e o bairro que só a sugestão pôs", () => {
  const picked = applySuggestion(empty, suggestion())
  expect(clearSuggestion(picked, empty)).toEqual({ street: "", number: "", neighborhood: "" })
})
test("limpar a rua mantém o número que o cliente já tinha digitado", () => {
  const before = { street: "Rua Sete", number: "12", neighborhood: "" }
  expect(clearSuggestion(applySuggestion(before, suggestion()), before)).toEqual({ street: "", number: "12", neighborhood: "" })
})
test("limpar sem sugestão escolhida só apaga a rua", () => {
  expect(clearSuggestion({ street: "Rua X", number: "5", neighborhood: "Centro" }, null)).toEqual({ street: "", number: "5", neighborhood: "Centro" })
})
