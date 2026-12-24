import { createHmac } from "node:crypto"
import { env, obj, parseMessage, same, str, type Incoming } from "./provider"

// O número da loja, que continua no celular, chega pelo YCloud (parceiro da Meta). Só recebe: o que o
// cliente manda e o que a loja escreve no celular. O sistema ainda não responde por este número.

export const ycloudEnabled = () => Boolean(env("YCLOUD_WEBHOOK_SECRET"))

/**
 * "YCloud-Signature: t=<segundos>,s=<hex>", sobre "<t>.<corpo como veio>". Sem prazo de validade: o
 * YCloud repete o aviso por até 2 horas, e a mensagem repetida já é barrada pelo id dela.
 */
export function validYcloudSignature(body: Buffer, header: string | null): boolean {
  const secret = env("YCLOUD_WEBHOOK_SECRET")
  if (!secret || !header) return false
  const parts = new Map(header.split(",").map((p) => [p.slice(0, p.indexOf("=")).trim(), p.slice(p.indexOf("=") + 1).trim()]))
  const t = parts.get("t")
  const s = parts.get("s")
  if (!t || !s) return false
  return same(s.toLowerCase(), createHmac("sha256", secret).update(`${t}.`).update(body).digest("hex"))
}

const digits = (v: unknown) => str(v).replace(/^\+/, "")

/** Aviso do YCloud → mensagem do cliente ou da loja. Os outros avisos (histórico, entrega) não interessam. */
export function parseYcloud(body: unknown): { from: "client" | "shop"; message: Incoming } | null {
  const event = obj(body)
  const client = event.type === "whatsapp.inbound_message.received"
  if (!client && event.type !== "whatsapp.smb.message.echoes") return null
  const m = obj(client ? event.whatsappInboundMessage : event.whatsappMessage)
  // Reação da loja não muda o pedido; "request_welcome" é só a conversa sendo aberta.
  if (m.type === "request_welcome" || (!client && m.type === "reaction")) return null
  const contact = digits(client ? m.from : m.to)
  const userId = str(client ? m.fromUserId : m.toUserId)
  // O resto é igual ao da Meta: só mudam os nomes em volta.
  const message = parseMessage(
    { ...m, id: m.wamid, from: contact, from_user_id: userId, timestamp: String(Math.floor(Date.parse(str(m.sendTime)) / 1000)) },
    [{ wa_id: contact, user_id: userId, profile: { name: client ? obj(m.customerProfile).name : "" } }]
  )
  return message && { from: client ? "client" : "shop", message }
}
