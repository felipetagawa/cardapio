import type { ParsedAddress } from "./parsePlace"

export type AddressFields = { street: string; number: string; neighborhood: string }

// Ao escolher uma sugestão do Google: a rua vai sem número/bairro/cidade (o endereço é montado
// pelos campos), o número e o bairro da sugestão só entram nos campos que estão vazios.
export function applySuggestion(fields: AddressFields, suggestion: ParsedAddress): AddressFields {
  return {
    street: suggestion.route ?? suggestion.formattedAddress,
    number: fields.number.trim() === "" && suggestion.streetNumber !== null ? suggestion.streetNumber : fields.number,
    neighborhood:
      fields.neighborhood.trim() === "" && suggestion.neighborhood !== null ? suggestion.neighborhood : fields.neighborhood,
  }
}

// O ponto do mapa vale enquanto o número digitado bate com o da sugestão. Sugestão sem número
// é o ponto da rua: continua bom o bastante para o mapa qualquer que seja o número.
export function shouldKeepPlace(suggestion: ParsedAddress, typedNumber: string): boolean {
  return suggestion.streetNumber === null || typedNumber.trim() === suggestion.streetNumber
}

// Tocou no × da rua: a rua fica vazia e o número e o bairro voltam ao que eram antes da sugestão
// (o que o cliente tinha digitado fica; o que só a sugestão pôs sai).
export function clearSuggestion(fields: AddressFields, beforePick: AddressFields | null): AddressFields {
  if (!beforePick) return { ...fields, street: "" }
  return { street: "", number: beforePick.number, neighborhood: beforePick.neighborhood }
}
