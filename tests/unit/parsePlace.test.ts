import { expect, test } from "vitest"
import { parsePlace } from "@/lib/maps/parsePlace"
const place = (locality: string) => ({
  formatted_address: "R. Sete de Setembro, 100 - Centro, José Bonifácio - SP",
  address_components: [
    { long_name: "Centro", short_name: "Centro", types: ["sublocality_level_1", "sublocality", "political"] },
    { long_name: locality, short_name: locality, types: ["administrative_area_level_2", "political"] },
  ],
  geometry: { location: { lat: () => -21.05, lng: () => -49.69 } },
}) as unknown as google.maps.places.PlaceResult
test("bairro e ponto", () => expect(parsePlace(place("José Bonifácio"))).toEqual({ formattedAddress: "R. Sete de Setembro, 100 - Centro, José Bonifácio - SP", neighborhood: "Centro", lat: -21.05, lng: -49.69, inCity: true, route: null, streetNumber: null }))
test("fora da cidade", () => expect(parsePlace(place("Mirassol"))?.inCity).toBe(false))
test("sem geometria", () => expect(parsePlace({ formatted_address: "x" } as google.maps.places.PlaceResult)).toBeNull())
test("rua e número separados", () => {
  const p = place("José Bonifácio")
  p.address_components!.unshift(
    { long_name: "100", short_name: "100", types: ["street_number"] },
    { long_name: "Rua Sete de Setembro", short_name: "R. Sete de Setembro", types: ["route"] },
  )
  expect(parsePlace(p)).toMatchObject({ route: "Rua Sete de Setembro", streetNumber: "100" })
})
