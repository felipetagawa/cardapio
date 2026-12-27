import { normalizeName } from "@/lib/voice/fuzzy"

// O nome no cupom. O do contato é o que alguém salvou no celular da loja: "Maria Pastel 🥟", "Cliente
// Rua 7". Na dúvida, nenhum nome é melhor que um errado: o número e o endereço já identificam.

const TITLE = /^(dona|seu|sra?|dra?|tia|tio)\.?$/i

/** Só o primeiro nome, para caber grande no cupom. "Dona Maria" fica inteiro: "Dona" sozinho não diz quem é. */
export function firstName(name: string): string {
  const [first, second] = name.trim().split(/\s+/)
  return second && TITLE.test(first) ? `${first} ${second}` : first
}

/** Palavras de contato que descrevem alguém ou um lugar, não são nome. */
const NOT_A_NAME = new Set(
  ("cliente clientes contato numero novo nova whatsapp zap pedido entrega entregador motoboy pix sem nome desconhecido " +
    "rua avenida av travessa bairro centro jardim jd vila parque pq residencial conjunto cohab cdhu distrito loteamento bis " +
    "casa apto apartamento predio condominio chacara sitio fazenda " +
    "loja mercado mercadinho bar lanchonete padaria farmacia posto escola igreja salao oficina empresa hotel hospital grupo " +
    "vizinho vizinha amigo amiga amor mae pai filho filha irmao irma primo prima esposa marido namorado namorada " +
    "moco moca homem mulher menino menina rapaz senhor senhora gas agua luz internet taxi uber o a os as e um uma no na").split(" ")
)

function isName(word: string | undefined): word is string {
  // `normalizeName` tira "de", "do", "da" e "pastel": sobra vazio, e também não é nome.
  const plain = normalizeName(word ?? "")
  return plain.length >= 2 && /[aeiouy]/.test(plain) && !NOT_A_NAME.has(plain)
}

const LINK = /^(de|do|da|dos|das)$/i

/**
 * O último nome, ou null se nada parece nome de gente. A loja salva o contato com o bairro na frente
 * ("Centro Maria"): a primeira palavra seria o bairro. "da moto" e "da Silva" completam o nome de antes.
 */
export function lastName(contact: string): string | null {
  // NFKC: as letras enfeitadas ("𝓜𝓪𝓻𝓲𝓪") viram letras comuns, que a impressora tem.
  const words = contact.normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}'’.\s-]/gu, " ").trim().split(/\s+/)
  for (let i = words.length - 1; i >= 0; i--) {
    const [before, word] = [words[i - 1] ?? "", words[i]]
    if (/\d/.test(word) || TITLE.test(word) || LINK.test(before) || !isName(word)) continue
    return TITLE.test(before) ? `${before} ${word}` : word
  }
  return null
}
