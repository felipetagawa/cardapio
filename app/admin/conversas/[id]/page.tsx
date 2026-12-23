"use client"

import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, Check, Pencil, RefreshCw } from "lucide-react"
import { groupExtraNames } from "@/lib/domain/extras"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import { changeToBring } from "@/lib/domain/pricing"
import { waLink } from "@/lib/domain/whatsapp"
import type { QueueOrder } from "@/lib/orders/types"
import type { ConversationDetail } from "@/lib/whatsapp/panel"
import { useNotice } from "../../AdminShell"
import { useQueue } from "../../QueueProvider"
import { call, usePoll } from "../api"
import { TONES, buttons, describe, shownPhone, shownTime } from "../view"

const btn = "flex min-h-[56px] items-center justify-center gap-2 rounded-2xl px-4 font-bold disabled:opacity-60"
const outline = `${btn} border border-stone-700 text-[17px] text-stone-100`

export default function ConversationPage() {
  const { id } = useParams() as { id: string }
  const router = useRouter()
  const { upsert } = useQueue()
  const { showNotice } = useNotice()
  const { data, error, refresh } = usePoll<{ conversation: ConversationDetail }>(`/${id}`)
  const [busy, setBusy] = useState<"launch" | "dismiss" | "reread" | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const c = data?.conversation ?? null

  // Mensagem nova: desce até ela, como no WhatsApp.
  const end = useRef<HTMLDivElement>(null)
  const seen = c?.seen
  useEffect(() => {
    if (seen !== undefined) end.current?.scrollIntoView({ block: "end" })
  }, [seen])

  const act = async (action: "launch" | "dismiss" | "reread") => {
    if (!c || busy) return
    setBusy(action)
    setActionError(null)
    try {
      const result = await call<{ order?: QueueOrder }>(`/${id}`, { method: "POST", body: { action, seen: c.seen, seq: c.seq } })
      if (result.order) {
        upsert(result.order)
        showNotice(`Pedido #${result.order.number} na fila`, result.order.id)
        router.push("/admin")
        return
      }
      if (action === "dismiss") return router.push("/admin/conversas")
      await refresh()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Não deu certo. Tente de novo")
      await refresh()
    }
    setBusy(null)
  }

  if (!c) {
    return (
      <div className="flex flex-col gap-4 px-4 pt-4">
        <Back />
        <p className="py-10 text-center text-[17px] text-stone-400">{error ?? "Carregando a conversa…"}</p>
      </div>
    )
  }

  const d = describe(c, c.messages.some((m) => m.from === "system" && m.current && !m.failed))
  const can = buttons(c)
  return (
    <div className="flex flex-col">
      <header className="flex items-center gap-3 border-b border-stone-800 px-4 pb-3.5 pt-4">
        <Back />
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate text-[22px] font-extrabold leading-tight">{c.name ?? shownPhone(c.phone) ?? "Sem nome"}</h1>
          {c.phone && (
            <a href={waLink(c.phone, "")} target="_blank" rel="noreferrer" className="text-[15px] font-semibold text-sky-300">
              {shownPhone(c.phone)} · abrir no WhatsApp
            </a>
          )}
        </div>
      </header>

      <main className="flex flex-col gap-4 px-4 pb-6 pt-4">
        <section aria-label="Mensagens" className="flex flex-col gap-2">
          {c.messages.map((m) => (
            <div key={m.id} className={`flex ${m.from === "client" ? "justify-start" : "justify-end"} ${m.current ? "" : "opacity-50"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${
                  m.from === "client" ? "rounded-bl-md bg-stone-800" : m.failed ? "rounded-br-md bg-red-950" : "rounded-br-md bg-green-950"
                }`}
              >
                <p className="whitespace-pre-wrap break-words text-[17px] leading-snug text-stone-50">{m.text.replace(/\*([^*\n]+)\*/g, "$1") || "…"}</p>
                <p className="mt-0.5 text-right text-[12px] text-stone-400">
                  {m.from === "system" ? (m.failed ? "não chegou no cliente · " : "sistema · ") : m.from === "shop" ? "você · " : ""}
                  {shownTime(m.at)}
                </p>
              </div>
            </div>
          ))}
        </section>

        <section role="status" className="flex flex-col gap-2 rounded-2xl border border-stone-700 bg-stone-900 p-4">
          <span className={`self-start rounded-md px-2 py-0.5 text-[15px] font-extrabold ${TONES[d.tone]}`}>{d.label}</span>
          {d.text && <p className="text-[18px] font-bold leading-snug text-stone-50">{d.text}</p>}
          {c.question && c.state === "NEEDS_YOU" && (
            <p className="whitespace-pre-wrap text-[16px] leading-snug text-stone-300">{c.question}</p>
          )}
          {c.order && <OrderBox order={c.order} />}
        </section>

        {actionError && (
          <p role="alert" className="rounded-xl bg-red-950 px-3.5 py-2.5 text-[16px] font-bold text-red-200">
            {actionError}
          </p>
        )}

        {(can.edit || can.dismiss) && (
          <div className="flex flex-col gap-2.5">
            {can.launch && (
              <button type="button" onClick={() => act("launch")} disabled={busy !== null} className={`${btn} bg-orange-500 text-[20px] font-extrabold text-stone-900`}>
                <Check size={22} strokeWidth={2.8} aria-hidden="true" /> {busy === "launch" ? "Lançando…" : "Lançar e imprimir"}
              </button>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              {can.edit && (
                <Link href={`/admin/pedido/novo?conversa=${c.id}`} className={can.launch ? outline : `${btn} col-span-2 bg-orange-500 text-[19px] font-extrabold text-stone-900`}>
                  <Pencil size={18} aria-hidden="true" /> {can.launch ? "Corrigir" : c.order ? "Completar e lançar" : "Lançar à mão"}
                </Link>
              )}
              {can.reread && (
                <button type="button" onClick={() => act("reread")} disabled={busy !== null} className={outline}>
                  <RefreshCw size={18} aria-hidden="true" /> {busy === "reread" ? "Lendo…" : "Ler de novo"}
                </button>
              )}
              {can.dismiss && (
                <button
                  type="button"
                  onClick={() => window.confirm("Encerrar sem lançar? Se o cliente escrever de novo, começa um pedido novo.") && act("dismiss")}
                  disabled={busy !== null}
                  className={`${btn} border border-red-900 text-[17px] text-red-300 ${can.launch && can.reread ? "col-span-2" : !can.launch && !can.reread ? "col-span-2" : ""}`}
                >
                  {busy === "dismiss" ? "Encerrando…" : "Encerrar"}
                </button>
              )}
            </div>
          </div>
        )}
        <div ref={end} />
      </main>
    </div>
  )
}

function Back() {
  return (
    <Link href="/admin/conversas" aria-label="Voltar para as conversas" className="-ml-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-stone-200">
      <ArrowLeft size={24} aria-hidden="true" />
    </Link>
  )
}

function OrderBox({ order }: { order: NonNullable<ConversationDetail["order"]> }) {
  const change = order.paymentMethod === "DINHEIRO" ? changeToBring(order.total, order.changeFor) : null
  const payment = order.paymentMethod ? paymentLabel(order.paymentMethod) : "Pagamento a combinar"
  return (
    <div className="flex flex-col gap-2.5 border-t border-stone-700 pt-3">
      <ul className="flex flex-col gap-1.5">
        {order.items.map((i, n) => (
          <li key={n} className="flex flex-col">
            <span className="text-[19px] font-extrabold leading-tight text-stone-50">
              {i.quantity}x {i.name}
            </span>
            {i.removals.map((r) => (
              <span key={r} className="pl-6 text-[16px] font-extrabold uppercase text-red-300">
                sem {r}
              </span>
            ))}
            {groupExtraNames(i.extras).map((e) => (
              <span key={e} className="pl-6 text-[16px] font-semibold text-stone-300">
                + {e}
              </span>
            ))}
          </li>
        ))}
      </ul>
      {order.note && <p className="text-[16px] font-bold text-amber-200">Obs.: {order.note}</p>}
      <p className="text-[17px] leading-snug text-stone-200">
        {order.pickup
          ? "Retirada no balcão"
          : order.address
            ? [order.address, order.neighborhood, order.reference].filter(Boolean).join(" · ")
            : "Sem endereço"}
      </p>
      <p className="text-[17px] leading-snug text-stone-200">
        {payment}
        {order.paid ? " · já pago" : ""}
        {change !== null ? ` · troco pra ${formatBRL(order.changeFor!)} (levar ${formatBRL(change)})` : ""}
      </p>
      <p className="flex items-baseline justify-between text-[20px] font-extrabold tabular-nums text-stone-50">
        <span>Total</span>
        <span>
          {!order.pickup && order.deliveryFee > 0 && <span className="mr-2 text-[14px] font-semibold text-stone-400">com entrega</span>}
          {formatBRL(order.total)}
        </span>
      </p>
    </div>
  )
}
