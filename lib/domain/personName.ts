// O nome de quem pede, sem o bairro. A loja salva o contato com o bairro junto ("Jorja Costa Lúcia"),
// e no cupom o bairro só vale no endereço. Sai só o que está na lista da cidade: cortar por posição
// (primeira ou última palavra) já deixou o bairro no lugar da pessoa, ou só o sobrenome.

/** Como o bairro pode começar: "Res. Jorja Costa", "Jd das Flores". */
const KIND = "(?:residencial|resid|res|loteamento|lot|conjunto habitacional|conjunto|conj hab|conj|cohab|jardim|jd|vila|vl|parque|pq|bairro)"
const LINK = "(?:do|da|dos|das|de)"

/** Bairros de José Bonifácio-SP (lista dos Correios), sem o tipo nem o número. */
const NEIGHBORHOODS = [
  "centro", "aclimacao", "alcy sansone", "americas", "amoreiras", "bela vista", "bernardo luiz", "boa vista dos castilhos",
  "boa vista", "bosque", "brancate", "carlos cassetari", "cerradao", "clemente gomes pereira", "cristo rei",
  "fernando dos reis laureano", "florenca", "flores", "frigorifico", "guanabara", "independencia", "israel luciano vieira",
  "jorge ignacio", "jorja costa", "jose catarucci", "jose de almeida", "julio quinto", "luiz ant capobianco", "capobianco",
  "luiz f sobrinho", "manoel rodrigues", "monsenhor angelo angioni", "monte alegre", "monte carlo", "morada do sol",
  "nilso mapelli", "nova conceicao", "nova esperanca", "nova iorque", "paineiras", "palmeiras", "panorama", "parque do trevo",
  "trevo", "patriarca", "por do sol", "primavera", "roque carbone", "rosario", "rosas", "santa luzia", "santa maria",
  "santa terezinha", "sao joao", "sao joaquim", "sao jose", "saudade", "terra nostra", "valentim ciani", "veneza",
  "village terra nostra", "vista alegre",
]
/** Também são nome ou sobrenome de gente: só valem como bairro com o tipo na frente. */
const ALSO_PEOPLE = ["figueiredo", "machados", "magalhaes", "parra", "vitoria", "vitoriano"]
const NEEDS_KIND = new Set(["flores", "rosario", "rosas", "saudade", "americas", "trevo", "palmeiras"])

const longestFirst = (names: string[]) => [...names].sort((a, b) => b.length - a.length).join("|")
const PLACE =
  `(?:${KIND} (?:${LINK} )?(?:${longestFirst([...NEIGHBORHOODS, ...ALSO_PEOPLE])})` +
  `|(?:${longestFirst(NEIGHBORHOODS.filter((n) => !NEEDS_KIND.has(n)))}))(?: (?:i{1,3}|[1-3]))?`
const AT_START = new RegExp(`^${PLACE}(?= |$)`)
const AT_END = new RegExp(`(?:^| )${PLACE}$`)

const plain = (word: string) => word.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "")
const count = (text: string) => text.split(" ").filter(Boolean).length

/** O contato sem o bairro; null quando não sobra ninguém. */
export function personName(contact: string | null): string | null {
  // Palavras como estão escritas; as que são só sinal ou emoji não contam para achar o bairro.
  let words = (contact ?? "").trim().split(/[\s/|()[\],]+/).filter(Boolean)
  const key = () => words.map(plain).filter(Boolean).join(" ")
  const drop = (n: number, from: "start" | "end") => {
    const list = from === "start" ? words : [...words].reverse()
    let left = n
    let cut = 0
    while (left > 0 && cut < list.length) if (plain(list[cut++])) left--
    // O traço entre o bairro e o nome vai junto.
    while (cut < list.length && /^[-–—.:•]+$/.test(list[cut])) cut++
    words = from === "start" ? words.slice(cut) : words.slice(0, words.length - cut)
  }
  const start = AT_START.exec(key())
  if (start) drop(count(start[0]), "start")
  else {
    const end = AT_END.exec(key())
    if (end) drop(count(end[0]), "end")
  }
  // Sobrou só sinal ou emoji: não é ninguém.
  return words.some((w) => /[\p{L}\p{N}]/u.test(w)) ? words.join(" ") : null
}

const TITLE = /^(dona|seu|sra?|dra?|tia|tio)\.?$/i
/** Começo de um bairro fora da lista: não dá para saber onde o nome começa. */
const PLACE_START = new RegExp(`^(?:${KIND}|santa|santo|sao|nova|novo|alto)$`)

/** Só o primeiro nome, para o cupom, de um nome já sem o bairro. "Dona Cida" fica inteiro. */
export function firstName(name: string): string {
  const [first, second] = name.trim().split(/\s+/)
  if (PLACE_START.test(plain(first))) return name
  return second && TITLE.test(first) ? `${first} ${second}` : first
}
