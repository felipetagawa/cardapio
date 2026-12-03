import { expect, test } from "vitest"
import { classifyAddressMatch, streetCore, streetSimilarity, voicePlaceText } from "@/lib/maps/voiceAddress"

test("só o nome da rua", () => {
  expect(streetCore("R. Sete de Setembro, 450")).toBe("Sete de Setembro")
  expect(streetCore("Avenida Brasil 1020")).toBe("Brasil")
})
test("rua falada parecida com a do mapa: achou", () => {
  expect(classifyAddressMatch("rua sete de setembro", [{ route: "Rua Sete de Setembro" }])).toBe("good")
  expect(classifyAddressMatch("Rua 7 de Setembro", [{ route: "R. Sete de Setembro" }])).toBe("weak")
})
test("rua que não existe: o Google devolve outra rua (talvez) ou nada (não achou)", () => {
  expect(classifyAddressMatch("Rua dos Unicórnios", [{ route: "Rua dos Expedicionários" }])).toBe("weak")
  expect(classifyAddressMatch("Rua dos Unicórnios", [])).toBe("none")
  expect(streetSimilarity("Rua dos Unicórnios", "Rua dos Expedicionários")).toBeLessThan(0.75)
})
test("texto do campo: rua e número, usando o número falado quando o mapa só tem a rua", () => {
  const place = { formattedAddress: "R. Bahia - Centro", neighborhood: "Centro", lat: 1, lng: 2, inCity: true, route: "Rua Bahia", streetNumber: null }
  expect(voicePlaceText(place, "88")).toBe("Rua Bahia, 88")
  expect(voicePlaceText({ ...place, streetNumber: "90" }, "88")).toBe("Rua Bahia, 90")
})
