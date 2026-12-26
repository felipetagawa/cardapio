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

/** Falas do cliente que bastam para dizer que é a mesma conversa: só um cumprimento igual não serve. */
const SAME_CHAT_LINES = 3

/** O print novo mostra tudo o que o cliente já tinha escrito no anterior: é a mesma conversa, não outra pessoa. */
export function showsAllOf(previous: string, current: string): boolean {
  const said = (transcript: string) =>
    transcript.split("\n").filter((l) => /^\s*cliente:/i.test(l)).map((l) => normalizeName(l.replace(/^\s*cliente:/i, ""))).filter((l) => l !== "")
  const now = new Set(said(current))
  const before = said(previous)
  return before.length >= SAME_CHAT_LINES && before.every((l) => now.has(l))
}

/** O mesmo contato em dois prints: pelo telefone, quando o topo é um número; senão pelo nome. */
export function contactKey(title: string | null): string | null {
  // O iPhone põe marcas invisíveis de direção e hífens especiais nos números.
  const clean = (title ?? "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\u2010-\u2015]/g, "-").trim()
  const digits = clean.replace(/\D/g, "")
  if (/^[\d\s+()-]+$/.test(clean) && digits.length >= 10) return `tel:${normalizePhoneBR(clean) ?? digits}`
  const name = normalizeName(clean)
  return name ? `nome:${name}` : null
}
