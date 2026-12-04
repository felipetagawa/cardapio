import { similarity } from "@/lib/voice/fuzzy"
import data from "./streets.json"
import { streetCore } from "./voiceAddress"

// Rua que a voz ouviu → rua da lista de José Bonifácio (lib/maps/streets.json, do OpenStreetMap).
// Sem IA e sem Google: compara palavra por palavra, sem ligar para acento, maiúscula, tipo ("Rua",
// "Avenida") e trocas de som comuns ("Marquês" × "Marchese", "Celeste" × "Seleste").

export type CityStreet = { type: string; name: string }
export const CITY_STREETS: CityStreet[] = data.streets

export type StreetMatch =
  /** Uma rua só, bem parecida. `changed`: o nome muda além de acento e maiúscula. */
  | { status: "strong"; street: CityStreet; changed: boolean }
  | { status: "weak"; options: CityStreet[] }
  | { status: "none" }

export const STRONG_SCORE = 0.88
export const WEAK_SCORE = 0.6
const STRONG_MARGIN = 0.06
const WORD_MATCH = 0.6
const MAX_OPTIONS = 3

export const streetFullName = (s: CityStreet) => (s.type ? `${s.type} ${s.name}` : s.name)

const TYPES = ["anel viario", "rua", "avenida", "alameda", "travessa", "estrada", "rodovia", "praca", "viela", "largo", "marginal"]
const TYPE_ABBREV: [RegExp, string][] = [
  [/^r\.?\s+/, "rua "],
  [/^av\.?\s+/, "avenida "],
  [/^al\.?\s+/, "alameda "],
  [/^tv\.?\s+/, "travessa "],
]
/** Palavras de ligação: quase não contam ("Marquês de Celeste" = "Marchese Celeste"). */
const CONNECTORS = new Set(["de", "da", "do", "das", "dos", "e", "d"])
const NUMBER_WORDS: Record<string, number> = {
  um: 1, uma: 1, primeiro: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19, vinte: 20, trinta: 30,
}

const plain = (s: string) =>
  s.replace(/ç/gi, "s").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()

/** Como a palavra soa: "Marquês" e "Marques" dão o mesmo; "Marchese" fica perto. */
export function soundKey(word: string): string {
  return plain(word)
    .replace(/[^a-z0-9]/g, "")
    .replace(/^h/, "")
    .replace(/ch(?=[ei])/g, "k") // italiano: Marchese, Bianchi
    .replace(/ch/g, "x")
    .replace(/qu(?=[ei])/g, "k")
    .replace(/q/g, "k")
    .replace(/c(?=[ei])/g, "s")
    .replace(/c/g, "k")
    .replace(/ph/g, "f")
    .replace(/lh/g, "li")
    .replace(/nh/g, "ni")
    .replace(/h/g, "")
    .replace(/y/g, "i")
    .replace(/w/g, "v")
    .replace(/z$/, "s")
    .replace(/m$/, "n") // som nasal no fim: "Catelam" = "Catelan"
    .replace(/(.)\1+/g, "$1")
}

/** Palavras do nome com números por extenso viram algarismos ("vinte e um" → "21"). */
function words(name: string): string[] {
  const raw = plain(name).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < raw.length; i++) {
    const n = NUMBER_WORDS[raw[i]]
    if (n === undefined) {
      out.push(raw[i])
      continue
    }
    const unit = NUMBER_WORDS[raw[i + 2] ?? ""]
    if ((n === 20 || n === 30) && raw[i + 1] === "e" && unit !== undefined && unit < 10) {
      out.push(String(n + unit))
      i += 2
    } else out.push(String(n))
  }
  return out
}

type Parsed = { type: string; content: string[]; joined: string }

function parse(type: string, name: string): Parsed {
  const content = words(name).filter((w) => !CONNECTORS.has(w)).map((w) => (/^\d+$/.test(w) ? w : soundKey(w)))
  return { type, content, joined: content.join(" ") }
}

function parseHeard(text: string): Parsed {
  let s = plain(text)
  for (const [re, full] of TYPE_ABBREV) s = s.replace(re, full)
  const type = TYPES.find((t) => s.startsWith(`${t} `)) ?? ""
  return parse(type, streetCore(text))
}

const typeKey = (type: string) => plain(type)

function wordScore(a: string, b: string): number {
  if (a === b) return 1
  if (/^\d+$/.test(a) || /^\d+$/.test(b)) return 0
  return similarity(a, b)
}

function score(heard: Parsed, cand: Parsed): number {
  if (heard.content.length === 0 || cand.content.length === 0) return 0
  const free = [...cand.content]
  let sum = 0
  for (const w of heard.content) {
    let best = -1
    let bestScore = 0
    free.forEach((c, i) => {
      const s = wordScore(w, c)
      if (s > bestScore) [best, bestScore] = [i, s]
    })
    if (best >= 0 && bestScore >= WORD_MATCH) {
      // Palavra só parecida vale bem menos que igual ("Maria" × "Mariano").
      sum += bestScore * bestScore
      free.splice(best, 1)
    }
  }
  const dice = (2 * sum) / (heard.content.length + cand.content.length)
  const whole = similarity(heard.joined, cand.joined)
  const typeBonus = !heard.type ? 0 : heard.type === typeKey(cand.type) ? 0.05 : -0.03
  return 0.8 * dice + 0.2 * whole + typeBonus
}

export function matchStreet(heard: string, streets: CityStreet[] = CITY_STREETS): StreetMatch {
  const h = parseHeard(heard)
  if (h.content.length === 0) return { status: "none" }
  // A mesma rua escrita de dois jeitos ("9 de Julho" e "Nove de Julho") conta uma vez só.
  const seen = new Set<string>()
  const ranked: { street: CityStreet; score: number }[] = []
  for (const street of streets) {
    const p = parse(typeKey(street.type), street.name)
    const key = `${p.type}|${p.joined}`
    if (seen.has(key)) continue
    seen.add(key)
    ranked.push({ street, score: score(h, p) })
  }
  ranked.sort((a, b) => b.score - a.score)
  const [first, second] = ranked
  if (!first || first.score < WEAK_SCORE) return { status: "none" }
  if (first.score >= STRONG_SCORE && (!second || first.score - second.score >= STRONG_MARGIN)) {
    const sameName = plain(streetCore(heard)) === plain(first.street.name)
    const sameType = !h.type || h.type === typeKey(first.street.type)
    const changed = !(sameName && sameType)
    return { status: "strong", street: first.street, changed }
  }
  const options = ranked.filter((r) => r.score >= WEAK_SCORE && first.score - r.score <= 0.25).slice(0, MAX_OPTIONS)
  return { status: "weak", options: options.map((r) => r.street) }
}
