// "Tirar ingrediente": o que o cliente pediu sem ("Tomate", ou o texto livre de "Outro").
// Funções puras, usadas no link do cliente, no painel, no servidor e no cupom.

export const MAX_REMOVALS = 8
export const MAX_REMOVAL_LEN = 40

const capitalize = (s: string) => (s ? s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1) : s)

/**
 * "Presunto, mussarela, bacon e orégano." → ["Presunto", "Mussarela", "Bacon", "Orégano"].
 * A mesma regra está no SQL da migração 20261203200000_tirar_ingrediente.
 */
export function ingredientsFromDescription(description: string | null): string[] {
  if (!description) return []
  const text = description.trim().replace(/\.$/, "").replace(/\s+e\s+([^,]+)$/, ", $1")
  return text
    .split(",")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .map(capitalize)
}

/**
 * Campo "Ingredientes" do editor de produto: "Presunto, tomate, cebola" ou uma lista.
 * `undefined` (campo não enviado) não mexe no que está gravado.
 */
export function parseIngredients(raw: unknown): string[] | undefined {
  if (raw === undefined) return undefined
  const parts = typeof raw === "string" ? raw.split(",") : Array.isArray(raw) ? raw : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of parts) {
    if (typeof part !== "string") continue
    const text = capitalize(part.trim().replace(/\s+/g, " ").slice(0, MAX_REMOVAL_LEN).trim())
    const key = text.toLocaleLowerCase("pt-BR")
    if (!text || seen.has(key)) continue
    seen.add(key)
    out.push(text)
  }
  return out.slice(0, 30)
}

/** Lista limpa, na ordem em que veio: sem espaços sobrando, vazios e repetidos (sem olhar maiúscula). */
export function normalizeRemovals(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const value of raw) {
    if (typeof value !== "string") continue
    const text = value.trim().replace(/\s+/g, " ").slice(0, MAX_REMOVAL_LEN).trim()
    const key = text.toLocaleLowerCase("pt-BR")
    if (!text || seen.has(key)) continue
    seen.add(key)
    out.push(text)
    if (out.length === MAX_REMOVALS) break
  }
  return out
}

/** Parte da identidade da linha: o mesmo pastel "sem tomate" e "sem Tomate" é uma linha só. */
export function removalsKey(removals: string[]): string {
  return removals
    .map((r) => r.toLocaleLowerCase("pt-BR"))
    .sort()
    .join("|")
}

/** "Sem tomate, sem cebola" */
export function removalsLabel(removals: string[]): string {
  return capitalize(removals.map((r) => `sem ${r.toLocaleLowerCase("pt-BR")}`).join(", "))
}
