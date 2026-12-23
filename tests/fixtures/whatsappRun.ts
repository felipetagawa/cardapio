import type { Catalog } from "@/lib/catalog"
import type { ChatMessage } from "@/lib/whatsapp/messages"
import { checkChat } from "@/lib/whatsapp/read"
import { decide, type Outcome, type Reply } from "@/lib/whatsapp/step"
import type { Chat, Expected, Reading } from "./whatsappChats"

// Roda uma conversa de exemplo e devolve o que não bateu com o esperado (lista vazia = certo).

export function toMessages(chat: Chat): ChatMessage[] {
  return chat.chat.map((t, i) =>
    "client" in t
      ? { from: "client", text: t.client, at: i * 5_000 }
      : "summary" in t
        ? { from: "system", text: t.summary, at: i * 5_000, sent: { kind: "answer" } }
        : { from: "system", text: t.text, at: i * 5_000, sent: { kind: "ask", asks: t.ask } }
  )
}

/** Leitura escrita à mão → o que a IA devolveria. */
export function toRaw(r: Reading, catalog: Catalog): unknown {
  const find = (list: { id: number; name: string }[], name: string) => {
    const found = list.find((x) => x.name === name)
    if (!found) throw new Error(`não está no cardápio: ${name}`)
    return found.id
  }
  const product = (name: string) => find(catalog.products, name)
  const changes = (x: { extras?: string[]; removals?: string[] }) => ({
    extraIds: (x.extras ?? []).map((e) => find(catalog.extras.filter((c) => c.categorySlug === "salgados"), e)),
    removals: x.removals ?? [],
  })
  return {
    ...r,
    items: (r.items ?? []).map((i) => ({
      productId: product(i.name),
      quantity: i.quantity ?? 1,
      ...changes(i),
      exceptions: (i.exceptions ?? []).map((e) => ({ quantity: e.quantity, ...changes(e) })),
      heard: i.heard ?? i.name,
    })),
    unknown: (r.unknown ?? []).map((u) => ({ quantity: 1, reason: "", ...u })),
    unclear: (r.unclear ?? []).map((u) => ({ ...u, options: (u.options ?? []).map(product) })),
    questions: (r.questions ?? []).map((q) => ({ topic: q.topic, heard: q.heard, ...(q.product ? { productId: product(q.product) } : {}) })),
    paymentMethod: r.paymentMethod ?? "NENHUM",
    intent: r.intent ?? "PEDIDO",
  }
}

export function runChat(chat: Chat, raw: unknown, catalog: Catalog): Reply | Outcome {
  const messages = toMessages(chat)
  const asked = messages.flatMap((m) => (m.sent?.kind === "ask" ? m.sent.asks : []))
  return decide(messages, checkChat(raw, catalog, { asked }), {
    catalog,
    lastAddress: chat.lastAddress ?? null,
    hasOrderToday: false,
    menuUrl: "https://exemplo.test",
  })
}

export function mismatches(got: Reply | Outcome, want: Expected, catalog: Catalog): string[] {
  const out: string[] = []
  const check = (label: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${label}: veio ${JSON.stringify(a)}, esperado ${JSON.stringify(b)}`)
  }
  const matches = (label: string, text: string | null, re: RegExp | undefined) => {
    if (re && !re.test(text ?? "")) out.push(`${label}: "${text}" não bate com ${re}`)
  }
  if (got.kind !== want.kind) return [`passo: veio ${JSON.stringify(got)}, esperado ${want.kind}`]
  if (got.kind === "summary" && want.kind === "summary") {
    const extra = (id: number) => catalog.extras.find((e) => e.id === id)?.name
    // O mesmo item em duas linhas ou numa só dá no mesmo.
    const count = new Map<string, number>()
    for (const i of got.order.items) {
      const key = [i.name, ...i.extraIds.map((id) => `+${extra(id)}`).sort(), ...i.removals.map((r) => `-${r}`).sort()].join(" ")
      count.set(key, (count.get(key) ?? 0) + i.quantity)
    }
    check("itens", Array.from(count, ([k, n]) => `${n}x ${k}`).sort(), [...want.items].sort())
    check("total", got.order.total, want.total)
    check("retirada", got.order.pickup, want.pickup ?? false)
    check("pagamento", got.order.paymentMethod, want.pay)
    check("troco pra", got.order.changeFor, want.changeFor ?? null)
    matches("endereço", got.order.address, want.address)
    matches("texto", got.text, want.text)
  }
  if (got.kind === "ask" && want.kind === "ask") {
    check("perguntas", [...got.asks].sort(), [...want.asks].sort())
    matches("texto", got.text, want.text)
  }
  if (got.kind === "answer" && want.kind === "answer") matches("texto", got.text, want.text)
  if (got.kind === "handoff" && want.kind === "handoff") matches("motivo", got.reason, want.reason)
  return out
}
