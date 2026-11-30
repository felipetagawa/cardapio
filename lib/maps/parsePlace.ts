import { normalize } from "@/lib/domain/search"

export type ParsedAddress = {
  formattedAddress: string
  neighborhood: string | null
  lat: number
  lng: number
  inCity: boolean
}

const CITY = "José Bonifácio"

export function parsePlace(place: google.maps.places.PlaceResult): ParsedAddress | null {
  const location = place.geometry?.location
  if (!location) return null
  const components = place.address_components ?? []
  const component = (type: string) => components.find((c) => c.types.includes(type))?.long_name ?? null
  const city = component("locality") ?? component("administrative_area_level_2")
  return {
    formattedAddress: place.formatted_address ?? "",
    neighborhood: component("sublocality_level_1") ?? component("sublocality") ?? component("neighborhood"),
    lat: location.lat(),
    lng: location.lng(),
    inCity: city !== null && normalize(city) === normalize(CITY),
  }
}
