import { normalizeName } from "@/lib/voice/fuzzy"

// O nome no cupom. O do contato é o que alguém salvou no celular da loja: "Maria Pastel 🥟", "Cliente
// Rua 7". Na dúvida, nenhum nome é melhor que um errado: o número e o endereço já identificam.

const TITLE = /^(dona|seu|sra?|dra?|tia|tio)\.?$/i

/** Só o primeiro nome, para caber grande no cupom. "Dona Maria" fica inteiro: "Dona" sozinho não diz quem é. */
export function firstName(name: string): string {
  const [first, second] = name.trim().split(/\s+/)
  return second && TITLE.test(first) ? `${first} ${second}` : first
}

/** Contato que começa assim descreve alguém ou alguma coisa, não é um nome. */
const NOT_A_NAME = new Set(
  ("cliente clientes contato numero novo nova whatsapp zap pedido entrega entregador motoboy pix sem nome desconhecido " +
    "rua avenida av travessa bairro casa apto apartamento predio condominio chacara sitio fazenda " +
    "loja mercado mercadinho bar lanchonete padaria farmacia posto escola igreja salao oficina empresa hotel hospital grupo " +
    "vizinho vizinha amigo amiga amor mae pai filho filha irmao irma primo prima esposa marido namorado namorada " +
    "moco moca homem mulher menino menina rapaz senhor senhora gas agua luz internet taxi uber o a os as e um uma no na").split(" ")
)

function isName(word: string | undefined): word is string {
  // `normalizeName` tira "de", "do", "da" e "pastel": sobra vazio, e também não é nome.
  const plain = normalizeName(word ?? "")
  return plain.length >= 2 && /[aeiouy]/.test(plain) && !NOT_A_NAME.has(plain)
}

/** O primeiro nome de um contato, ou null se não parece nome de gente. */
export function contactName(contact: string): string | null {
  // NFKC: as letras enfeitadas ("𝓜𝓪𝓻𝓲𝓪") viram letras comuns, que a impressora tem.
  const words = contact.normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}'’.\s-]/gu, " ").trim().split(/\s+/)
  const [first, second] = words
  if (/\d/.test(first ?? "")) return null
  if (TITLE.test(first ?? "")) return isName(second) && !/\d/.test(second) ? `${first} ${second}` : null
  return isName(first) ? first : null
}
