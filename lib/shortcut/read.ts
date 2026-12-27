import type { Catalog } from "@/lib/catalog"
import { normalizePhoneBR } from "@/lib/domain/whatsapp"
import type { CityStreet } from "@/lib/maps/streetMatch"
import { normalizeName } from "@/lib/voice/fuzzy"
import { UNREAD_CHOICES } from "@/lib/voice/schema"
import { checkChat, type ChatRead } from "@/lib/whatsapp/read"

// Confere a leitura do print do atalho: as regras da conversa em texto, mais o texto lido e o contato.

export type SnapRead = {
  contactTitle: string | null
  transcript: string
  chat: ChatRead
  /** null: a IA não disse; vale como dúvida. */
  unread: (typeof UNREAD_CHOICES)[number] | null
  cutStart: boolean
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "")

export function checkSnap(raw: unknown, catalog: Catalog, opts: { streets?: CityStreet[] } = {}): SnapRead {
  const chat = checkChat(raw, catalog, opts)
  const read = raw as Record<string, unknown>
  return {
    contactTitle: text(read.contactTitle) || null,
    transcript: text(read.transcript),
    chat,
    unread: UNREAD_CHOICES.find((u) => u === read.unread) ?? null,
    cutStart: read.cutStart === true,
  }
}

/** O que o cliente escreveu, uma fala por linha. Sem dizer de quem é, conta como do cliente. */
const said = (transcript: string) =>
  transcript.split("\n").filter((l) => !/^\s*loja:/i.test(l)).map((l) => normalizeName(l.replace(/^\s*cliente:/i, ""))).filter((l) => l !== "")

/** Falas do cliente que bastam para dizer que é a mesma conversa: só um cumprimento igual não serve. */
const SAME_CHAT_LINES = 3

/** O print novo mostra tudo o que o cliente já tinha escrito no anterior: é a mesma conversa, não outra pessoa. */
export function showsAllOf(previous: string, current: string): boolean {
  const now = new Set(said(current))
  const before = said(previous)
  return before.length >= SAME_CHAT_LINES && before.every((l) => now.has(l))
}

/** Palavras que aparecem na conversa de qualquer cliente: sozinhas, não dizem de quem é o pedido. */
const COMMON = new Set(
  ("oi ola opa bom boa dia tarde noite tudo bem blz beleza por favor pfv obrigado obrigada obg valeu vlw sim nao isso certo " +
    "pix dinheiro cartao credito debito troco para pra pro com sem que quero queria gostaria fazer pedido pedir uma uns umas " +
    "entrega entregar retirar retirada buscar busco audio foto manda mandar quanto fica tem voces vcs hoje aberto aqui moco moca amigo amiga").split(" ")
)
const tellsOrder = (line: string) => line.split(" ").some((w) => /[a-z]{3}/.test(w) && !COMMON.has(w))

/**
 * Dois prints com o mesmo nome no topo são da mesma conversa? Só se uma fala do pedido aparece nos
 * dois: o nome é o salvo no celular da loja, e duas clientes podem ser "Maria". Sem nenhuma fala do
 * pedido no anterior (só áudio, só cumprimento), o novo precisa mostrar tudo o que havia nele.
 */
export function sameTalk(previous: string, current: string): boolean {
  const now = new Set(said(current))
  const before = said(previous)
  const order = before.filter(tellsOrder)
  return order.length > 0 ? order.some((l) => now.has(l)) : before.length > 0 && before.every((l) => now.has(l))
}

/** A loja escreveu o pedido inteiro ("Fechado: ..."): não há parte dele em outro print. */
export const hasSummary = (transcript: string) => /^\s*loja:\s*(fechado|anotado)\b/im.test(transcript)

/** O mesmo contato em dois prints: pelo telefone, quando o topo é um número; senão pelo nome. */
export function contactKey(title: string | null): string | null {
  // O iPhone põe marcas invisíveis de direção e hífens especiais nos números.
  const clean = (title ?? "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\u2010-\u2015]/g, "-").trim()
  const digits = clean.replace(/\D/g, "")
  if (/^[\d\s+()-]+$/.test(clean) && digits.length >= 10) return `tel:${normalizePhoneBR(clean) ?? digits}`
  const name = normalizeName(clean)
  return name ? `nome:${name}` : null
}
