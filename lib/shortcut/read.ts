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

/** O mesmo contato em dois prints: pelo telefone, quando o topo é um número; senão pelo nome. */
export function contactKey(title: string | null): string | null {
  // O iPhone põe marcas invisíveis de direção e hífens especiais nos números.
  const clean = (title ?? "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\u2010-\u2015]/g, "-").trim()
  const digits = clean.replace(/\D/g, "")
  if (/^[\d\s+()-]+$/.test(clean) && digits.length >= 10) return `tel:${normalizePhoneBR(clean) ?? digits}`
  const name = normalizeName(clean)
  return name ? `nome:${name}` : null
}
