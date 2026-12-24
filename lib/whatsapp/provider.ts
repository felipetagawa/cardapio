import { createHmac, timingSafeEqual } from "node:crypto"

// O WhatsApp ligado direto na Meta: assinatura, formato do aviso e envio. O número da loja, que chega
// por um parceiro, está em ycloud.ts.

/** Uma versão da Graph API vale uns 2 anos. */
const GRAPH = "https://graph.facebook.com/v24.0"
const SEND_TIMEOUT_MS = 10_000

export const env = (name: string) => process.env[name]?.trim() ?? ""

/** Sem os segredos de nenhum dos dois webhooks, tudo do WhatsApp fica desligado e escondido no painel. */
export const whatsappEnabled = () => Boolean((env("WHATSAPP_VERIFY_TOKEN") && env("WHATSAPP_APP_SECRET")) || env("YCLOUD_WEBHOOK_SECRET"))

export const same = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Cadastro do endereço no painel da Meta: devolve o desafio se a senha combinada bate. */
export function webhookChallenge(params: URLSearchParams): string | null {
  const token = env("WHATSAPP_VERIFY_TOKEN")
  if (!token || params.get("hub.mode") !== "subscribe" || !same(params.get("hub.verify_token") ?? "", token)) return null
  return params.get("hub.challenge")
}

/** Assinatura da Meta sobre o corpo como veio, antes de virar JSON. */
export function validSignature(body: Buffer, header: string | null): boolean {
  const secret = env("WHATSAPP_APP_SECRET")
  if (!secret || !header) return false
  return same(header, `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`)
}

export type Incoming = {
  /** Número como o WhatsApp manda; quem esconde o número vem só com o id da pessoa na loja. */
  contact: string
  phone: string | null
  name: string | null
  waId: string
  text: string
  /** O que não é texto: "áudio", "foto"... */
  media: string | null
  sentAt: Date | null
  /** 👍 em cima de uma mensagem: o id dela. */
  reactionTo: string | null
}
export type Failure = { waId: string; reason: string }

/** Celular do Brasil com o 9: o WhatsApp manda contas antigas sem ele, e os pedidos são gravados com. */
export function brazilPhone(contact: string): string | null {
  const digits = contact.replace(/\D/g, "")
  if (digits !== contact || digits.length < 8) return null
  return /^55\d{2}[6-9]\d{7}$/.test(digits) ? `${digits.slice(0, 4)}9${digits.slice(4)}` : digits
}

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v)
export const obj = (v: unknown): Json => (isObject(v) ? v : {})
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : [])
export const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "")

const MEDIA: Record<string, string> = {
  audio: "áudio",
  image: "foto",
  video: "vídeo",
  document: "arquivo",
  location: "localização",
  contacts: "contato",
}

export function parseMessage(m: Json, contacts: Json[]): Incoming | null {
  const from = str(m.from)
  const userId = str(m.from_user_id)
  const waId = str(m.id)
  // Mensagem de grupo não é pedido.
  if (!waId || (!from && !userId) || m.group_id) return null
  const person = contacts.find((c) => (from && str(c.wa_id) === from) || (userId && str(c.user_id) === userId)) ?? {}
  const type = str(m.type)
  const seconds = Number(m.timestamp)
  const base = {
    contact: from || userId,
    phone: from ? brazilPhone(from) : null,
    name: str(obj(person.profile).name).slice(0, 80) || null,
    waId,
    sentAt: Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null,
    reactionTo: null,
  }
  const text = (value: string, media: string | null = null): Incoming => ({ ...base, text: value.slice(0, 2000), media })
  switch (type) {
    case "text":
      return text(str(obj(m.text).body))
    case "button":
      return text(str(obj(m.button).text))
    case "interactive": {
      const i = obj(m.interactive)
      return text(str(obj(i.button_reply).title) || str(obj(i.list_reply).title))
    }
    case "reaction":
      return { ...text(str(obj(m.reaction).emoji)), reactionTo: str(obj(m.reaction).message_id) }
    case "sticker":
      return text("", "figurinha")
    // Aviso do WhatsApp (trocou de número): não é o cliente falando.
    case "system":
      return null
    default:
      return text(str(obj(m[type]).caption), MEDIA[type] ?? "mensagem que o sistema não lê")
  }
}

/** Aviso da Meta → mensagens de clientes e respostas nossas que não foram entregues. */
export function parseWebhook(body: unknown): { messages: Incoming[]; failures: Failure[] } {
  const messages: Incoming[] = []
  const failures: Failure[] = []
  const ours = env("WHATSAPP_PHONE_NUMBER_ID")
  for (const entry of list(obj(body).entry)) {
    for (const change of list(entry.changes)) {
      if (change.field !== "messages") continue
      const value = obj(change.value)
      // O mesmo aplicativo pode ter mais de um número.
      const number = str(obj(value.metadata).phone_number_id)
      if (ours && number && number !== ours) continue
      const contacts = list(value.contacts)
      for (const m of list(value.messages)) {
        const parsed = parseMessage(m, contacts)
        if (parsed) messages.push(parsed)
      }
      for (const s of list(value.statuses)) {
        if (s.status === "failed") failures.push({ waId: str(s.id), reason: sendError(Number(obj(list(s.errors)[0]).code)) })
      }
    }
  }
  return { messages, failures }
}

/** Código de erro da Meta → o que dizer para o Felipe. */
export function sendError(code: number): string {
  if (code === 190) return "A chave de acesso da Meta venceu ou está errada."
  if (code === 131030) return "Este celular não está na lista de teste da Meta."
  if (code === 131047) return "Passou de 24 horas da última mensagem do cliente."
  if (code === 131042) return "Falta a forma de pagamento na conta da Meta."
  return Number.isFinite(code) && code > 0 ? `O WhatsApp recusou (código ${code}).` : "O WhatsApp não respondeu."
}

const NOT_ON_TEST_LIST = 131030

export type SendResult = { ok: true; waId: string | null } | { ok: false; reason: string }

async function post(to: Json, text: string): Promise<{ waId: string | null } | { code: number }> {
  const res = await fetch(`${GRAPH}/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...to, type: "text", text: { body: text, preview_url: false } }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    cache: "no-store",
  })
  const body = obj(await res.json().catch(() => null))
  if (res.ok) return { waId: str(list(body.messages)[0]?.id) || null }
  return { code: Number(obj(body.error).code) || 0 }
}

/** Manda uma mensagem de texto. Nunca lança: o motivo da falha vai para o painel. */
export async function sendText(to: { contact: string; phone: string | null }, text: string): Promise<SendResult> {
  // O token é do número de teste: o cliente da loja receberia a resposta de um número estranho.
  if (env("YCLOUD_WEBHOOK_SECRET")) return { ok: false, reason: "O sistema ainda não responde pelo número da loja." }
  if (!env("WHATSAPP_TOKEN") || !env("WHATSAPP_PHONE_NUMBER_ID")) return { ok: false, reason: "Falta a chave de acesso ou o número da Meta na Vercel." }
  try {
    let result = await post(to.phone ? { to: to.contact } : { recipient: to.contact }, text)
    // A lista de teste guarda o celular como foi digitado (com o 9); o WhatsApp pode mandar sem.
    if ("code" in result && result.code === NOT_ON_TEST_LIST && to.phone && to.phone !== to.contact) result = await post({ to: to.phone }, text)
    return "code" in result ? { ok: false, reason: sendError(result.code) } : { ok: true, waId: result.waId }
  } catch {
    return { ok: false, reason: sendError(0) }
  }
}
