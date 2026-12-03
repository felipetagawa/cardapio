import { similarity } from "@/lib/voice/fuzzy"
import { CITY_BOUNDS } from "./cityBounds"
import { parsePlace, type ParsedAddress } from "./parsePlace"

// Endereço falado → Google Maps (no navegador, com a chave do Maps). A escolha entre "achou",
// "talvez" e "não achou" é uma função pura, testada sem o Google.

export const GOOD_MATCH = 0.75

const ABBREV: [RegExp, string][] = [
  [/^r\.?\s+/i, "rua "],
  [/^av\.?\s+/i, "avenida "],
  [/^al\.?\s+/i, "alameda "],
  [/^tv\.?\s+/i, "travessa "],
]

/** Só o nome da rua: sem "Rua"/"Avenida" no começo e sem o número no fim. */
export function streetCore(text: string): string {
  let s = text.trim().replace(/,\s*\d.*$/, "").replace(/\s+\d+\s*$/, "")
  for (const [re, full] of ABBREV) s = s.replace(re, full)
  return s.replace(/^(rua|avenida|alameda|travessa|estrada|rodovia|praça|praca)\s+/i, "").trim()
}

export function streetSimilarity(heard: string, found: string): number {
  return similarity(streetCore(heard), streetCore(found))
}

export type AddressCandidate = { route: string | null }

export function classifyAddressMatch(heardStreet: string, candidates: AddressCandidate[]): "good" | "weak" | "none" {
  if (candidates.length === 0) return "none"
  const first = candidates[0].route ?? ""
  return streetSimilarity(heardStreet, first) >= GOOD_MATCH ? "good" : "weak"
}

export type AddressOption = { placeId: string; description: string; route: string }

export type VoiceAddressMatch =
  | { status: "good"; place: ParsedAddress; option: AddressOption; options: AddressOption[] }
  | { status: "weak"; options: AddressOption[] }
  | { status: "none" }
  | { status: "unavailable" }

const mapsReady = () => typeof google !== "undefined" && !!google.maps?.places

/** Detalhes (ponto no mapa, bairro) de uma sugestão do Google. */
export function placeFromOption(placeId: string): Promise<ParsedAddress | null> {
  if (!mapsReady()) return Promise.resolve(null)
  const service = new google.maps.places.PlacesService(document.createElement("div"))
  return new Promise((resolve) =>
    service.getDetails({ placeId, fields: ["formatted_address", "address_components", "geometry"] }, (place, status) =>
      resolve(status === google.maps.places.PlacesServiceStatus.OK && place ? parsePlace(place) : null)
    )
  )
}

export async function findVoiceAddress(street: string, number: string): Promise<VoiceAddressMatch> {
  if (!mapsReady()) return { status: "unavailable" }
  const input = `${street}${number ? `, ${number}` : ""}, José Bonifácio - SP`
  const service = new google.maps.places.AutocompleteService()
  const predictions = await new Promise<google.maps.places.AutocompletePrediction[]>((resolve) =>
    service.getPlacePredictions(
      // locationRestriction = só dentro da área da cidade (o "strictBounds" deste serviço).
      { input, locationRestriction: CITY_BOUNDS, componentRestrictions: { country: "br" }, types: ["address"] },
      (results, status) => resolve(status === google.maps.places.PlacesServiceStatus.OK && results ? results : [])
    )
  )
  const options: AddressOption[] = predictions.slice(0, 3).map((p) => ({
    placeId: p.place_id,
    description: p.description,
    route: streetCore(p.structured_formatting?.main_text ?? p.description),
  }))
  const status = classifyAddressMatch(street, options)
  if (status === "none") return { status: "none" }
  if (status === "good") {
    const place = await placeFromOption(options[0].placeId)
    if (place) return { status: "good", place, option: options[0], options }
  }
  return { status: "weak", options }
}

/** Texto do campo do painel (rua e número) e o ponto, como numa sugestão escolhida. */
export function voicePlaceText(place: ParsedAddress, heardNumber: string): string {
  if (!place.route) return place.formattedAddress
  const number = place.streetNumber ?? heardNumber
  return number ? `${place.route}, ${number}` : place.route
}
