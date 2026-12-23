import type { ChatMessage } from "@/lib/whatsapp/messages"

// Conversa exportada do WhatsApp (.txt) → mensagens, separadas por pedido.
// iPhone:  [22/12/2026, 19:03:11] Maria: boa noite
// Android: 22/12/2026 19:03 - Maria: boa noite     Web: parecido com o Android

const LINE = /^\[?(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\]?(?: -)? ([^:]+): (.*)$/
const NO_AUTHOR = /^\[?\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2}(?::\d{2})?\]?(?: -)? /
const MEDIA = /(áudio|imagem|vídeo|figurinha|documento|gif|mídia|audio|image|video|sticker|media).{0,12}(ocult|omitted)|\(arquivo anexado\)|<anexado:/i
/** Sem mensagem por 3 horas: a próxima já é outro pedido. */
const GAP_MS = 3 * 60 * 60_000

export function parseExport(raw: string, shopName: string): ChatMessage[][] {
  const messages: ChatMessage[] = []
  let skipping = false
  for (const line of raw.replace(/[\u200e\u200f\u202a-\u202e]/g, "").replace(/\u202f/g, " ").split(/\r?\n/)) {
    const m = LINE.exec(line)
    if (!m) {
      // Aviso do WhatsApp (sem autor) não é mensagem; o resto é a continuação da anterior.
      if (NO_AUTHOR.test(line)) skipping = true
      else if (!skipping && line.trim() && messages.length > 0) messages[messages.length - 1].text += `\n${line}`
      continue
    }
    skipping = false
    const [, d, mo, y, h, mi, s, author, text] = m
    const at = Date.UTC(Number(y) + (y.length === 2 ? 2000 : 0), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0))
    const from = author.trim().toLowerCase() === shopName.trim().toLowerCase() ? "shop" : "client"
    messages.push(MEDIA.test(text) ? { from, text: "[áudio, foto ou arquivo]", at, media: true } : { from, text, at })
  }
  const out: ChatMessage[][] = []
  for (const m of messages) {
    const current = out.at(-1)
    if (current && m.at - current.at(-1)!.at < GAP_MS) current.push(m)
    else out.push([m])
  }
  return out
}
