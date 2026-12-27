"use client"

import { paidWith, paymentText } from "@/lib/domain/payment"
import Link from "next/link"
import { useState } from "react"
import { ArrowUp, Check, Clock, LoaderCircle, MapPin, Pencil, Printer, Store, Undo2, X } from "lucide-react"
import { TIME_ZONE } from "@/lib/config"
import { formatBRL } from "@/lib/domain/format"
import type { OrderAction, QueueOrder } from "@/lib/orders/types"
import { printBadge, printButton, type PrintBadge, type PrintTone } from "@/lib/printing/view"
import { useQueue } from "../QueueProvider"
import { cardFlags } from "./queueView"
import { groupExtraNames } from "@/lib/domain/extras"

/** Toques que a Fila deixa desfazer por 10 s: "Pronto" e "Retirado". */
export type UndoableAction = "ready" | "dispatch"

type Props = {
  order: QueueOrder
  nowMs: number
  onDone: (order: QueueOrder, action: UndoableAction) => void
}

const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE })

function Tag({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-extrabold tracking-wide ${className}`}>
      {children}
    </span>
  )
}

const btnBase = "flex items-center justify-center gap-2 rounded-xl font-bold disabled:cursor-not-allowed"
const btnBig = `${btnBase} min-h-[56px] px-4 text-[16px] disabled:opacity-60`
const btnPrimary = `${btnBase} min-h-[56px] flex-1 px-4 text-[19px] font-extrabold bg-orange-500 text-stone-900 disabled:opacity-60`
// "Pronto" desligado enquanto o pedido está ALTERADO: apagado, mas legível.
const btnPrimaryBlocked = `${btnBase} min-h-[56px] flex-1 px-3 text-[16px] bg-stone-800 text-stone-300`
const btnOutline = "border border-stone-700 bg-transparent text-stone-100"
const btnSmall = `${btnBase} disabled:opacity-60 min-h-[44px] px-3.5 text-[15px] border`
// Rodapé com três botões (com estação de impressão): colunas iguais e ícone em cima do texto, para
// "Completar", "Imprimir" e "Cancelar" caberem numa linha num iPhone de 375 px.
const btnFooter =
  "flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1.5 text-[15px] font-bold leading-tight disabled:cursor-not-allowed disabled:opacity-60"

const PRINT_TONES: Record<PrintTone, string> = {
  muted: "border border-stone-600 text-stone-300",
  info: "bg-stone-800 text-stone-100",
  ok: "border border-green-800 text-green-300",
  warn: "border border-amber-600 bg-amber-950 text-amber-200",
  error: "border border-red-700 bg-red-950 text-red-200",
}

export function QueueCard({ order, nowMs, onDone }: Props) {
  const { act, printer } = useQueue()
  const [busy, setBusy] = useState<OrderAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const flags = cardFlags(order, nowMs)
  const badge = printBadge(order, printer)
  const canPrint = printButton(order, printer)
  const footerBtn = canPrint ? btnFooter : btnSmall
  const isDraft = order.stage === "DRAFT"

  const run = async (action: OrderAction) => {
    if (busy) return
    setBusy(action)
    setError(null)
    try {
      await act(order.id, action)
      if (action === "ready" || action === "dispatch") onDone(order, action)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não deu certo. Tente de novo")
    } finally {
      setBusy(null)
    }
  }

  const cancel = () => {
    if (window.confirm(`Cancelar o pedido #${order.number}?`)) void run("cancel")
  }

  const border = order.altered
    ? "border-2 border-yellow-400 bg-stone-900"
    : isDraft
      ? "border-2 border-dashed border-stone-600 bg-stone-950"
      : "border border-stone-800 bg-stone-900"

  const payment = order.paymentMethod
    ? paymentText(order) +
      (paidWith(order, "DINHEIRO") && order.changeFor ? ` (troco p/ ${formatBRL(order.changeFor)})` : "")
    : null

  return (
    <article className={`flex flex-col gap-3 rounded-2xl p-3.5 ${border}`} aria-label={`Pedido ${order.number}`}>
      <div className="flex items-center gap-2.5">
        <span className={`text-[30px] font-extrabold leading-none ${isDraft ? "text-stone-300" : "text-stone-50"}`}>
          #{order.number}
        </span>
        {flags.fromDay && <Tag className="border border-red-700 text-red-300">DE {flags.fromDay}</Tag>}
        {order.altered && (
          <Tag className="bg-yellow-400 text-stone-900">
            <Pencil size={12} strokeWidth={2.6} aria-hidden="true" /> ALTERADO
          </Tag>
        )}
        {isDraft && <Tag className="bg-stone-800 text-stone-200">RASCUNHO</Tag>}
        {order.stage === "QUEUED" && order.pinned && (
          <Tag className="bg-orange-950 text-orange-300">
            <ArrowUp size={12} strokeWidth={2.6} aria-hidden="true" /> NA FRENTE
          </Tag>
        )}
        {order.stage === "READY" && <Tag className="bg-green-900 text-green-200">PRONTO</Tag>}
        {order.stage === "OUT" && <Tag className="bg-sky-950 text-sky-200">NA RUA</Tag>}
        <span
          className={`ml-auto flex items-center gap-1.5 rounded-md px-2 py-1 text-[15px] font-bold ${
            flags.late ? "bg-red-950 text-red-300" : "text-stone-300"
          }`}
        >
          <Clock size={15} strokeWidth={2.2} aria-hidden="true" />
          {flags.fromDay ?? `${flags.minutes} min`}
        </span>
      </div>

      <FlagRow order={order} nothingToFry={flags.nothingToFry} badge={badge} />

      {badge && badge.actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {badge.actions.includes("confirm") && (
            <button
              type="button"
              onClick={() => run("printed")}
              disabled={busy !== null}
              className={`${btnSmall} border-amber-600 text-amber-200`}
            >
              <Check size={16} strokeWidth={2.6} aria-hidden="true" /> {busy === "printed" ? "Salvando…" : "Já saiu"}
            </button>
          )}
          {badge.actions.includes("retry") && (
            <button
              type="button"
              onClick={() => run("reprint")}
              disabled={busy !== null}
              className={`${btnSmall} border-stone-600 text-stone-100`}
            >
              <Printer size={16} aria-hidden="true" />{" "}
              {busy === "reprint" ? "Enviando…" : badge.actions.includes("confirm") ? "Imprimir de novo" : "Tentar de novo"}
            </button>
          )}
        </div>
      )}

      {order.items.length > 0 && (
        <ul className="flex flex-col gap-1 text-[20px] font-semibold leading-snug text-stone-50">
          {order.items.map((item, i) => (
            <li key={i}>
              <b className="font-extrabold">{item.quantity}×</b> {item.name}
              {item.removals.map((removal) => (
                <span key={`sem-${removal}`} className="ml-1.5 inline-block rounded-md bg-red-300 px-1.5 text-[17px] font-extrabold uppercase leading-snug text-stone-950">
                  sem {removal}
                </span>
              ))}
              {groupExtraNames(item.extras).map((extra) => (
                <span key={extra} className="text-orange-300"> + {extra}</span>
              ))}
            </li>
          ))}
        </ul>
      )}

      {order.note && (
        <p className="rounded-lg bg-stone-800 px-3 py-2 text-[17px] font-semibold text-stone-50">Obs: {order.note}</p>
      )}

      {order.altered && order.lastChange && (
        <p className="text-[16px] font-bold text-yellow-300">
          Mudou às {timeFmt.format(new Date(order.lastChange.at))}: {order.lastChange.summary}
        </p>
      )}

      <div className="flex items-start gap-2 text-[16px] text-stone-300">
        {order.pickup ? (
          <Store size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
        ) : (
          <MapPin size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
        )}
        <span>
          {order.pickup ? (
            <b className="text-stone-50">Retirada{order.customerName ? ` · ${order.customerName}` : ""}</b>
          ) : (
            <>
              {order.neighborhood && <b className="text-stone-50">{order.neighborhood} · </b>}
              {order.address || <span className="text-orange-300">sem endereço</span>}
            </>
          )}
          {" · "}
          {formatBRL(order.total)}
          {payment && ` · ${payment}`}
        </span>
      </div>

      {isDraft && flags.missing.length > 0 && (
        <p className="self-start rounded-lg bg-orange-950 px-3 py-1.5 text-[15px] font-bold text-orange-300">
          Falta: {flags.missing.join(" e ")}
        </p>
      )}

      {order.altered && (
        <button
          type="button"
          onClick={() => run("ackChange")}
          disabled={busy !== null}
          className={`${btnBig} border border-yellow-600 bg-yellow-950/40 text-yellow-300`}
        >
          <Check size={20} strokeWidth={2.6} aria-hidden="true" />
          {busy === "ackChange" ? "Salvando…" : "Vi a mudança"}
        </button>
      )}

      <StageButtons order={order} busy={busy} run={run} />

      {error && (
        <p role="alert" className="rounded-lg bg-red-950 px-3 py-2 text-[16px] font-bold text-red-200">
          {error}
        </p>
      )}

      <div
        className={`border-t border-stone-800 pt-3 ${canPrint ? "grid grid-cols-3 gap-2" : "flex flex-wrap gap-3"}`}
      >
        <Link href={`/admin/pedido/${order.id}`} className={`${footerBtn} ${isDraft ? "border-stone-500 text-stone-50" : "border-stone-700 text-stone-200"}`}>
          <Pencil size={16} aria-hidden="true" /> {isDraft ? "Completar" : "Editar"}
        </Link>
        {canPrint && (
          <button type="button" onClick={() => run("reprint")} disabled={busy !== null} className={`${footerBtn} border-stone-700 text-stone-200`}>
            <Printer size={16} aria-hidden="true" /> Imprimir
          </button>
        )}
        <button
          type="button"
          onClick={cancel}
          disabled={busy !== null}
          className={`${footerBtn} ${canPrint ? "" : "ml-auto"} border-red-900 text-red-300`}
        >
          {/* Na coluna estreita, "Cancelando…" não cabe: o ícone gira e o texto fica. */}
          {busy === "cancel" && canPrint ? (
            <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <X size={16} aria-hidden="true" />
          )}{" "}
          {busy === "cancel" && !canPrint ? "Cancelando…" : "Cancelar"}
        </button>
      </div>
    </article>
  )
}

function FlagRow({ order, nothingToFry, badge }: { order: QueueOrder; nothingToFry: boolean; badge: PrintBadge | null }) {
  const noPayment = (order.stage === "READY" || order.stage === "OUT") && !order.paymentMethod
  const tags: [string, string][] = []
  if (order.source === "WEB") tags.push(["PELO LINK", "border border-sky-700 text-sky-300"])
  if (order.source === "WHATSAPP") tags.push(["WHATSAPP", "border border-green-700 text-green-300"])
  if (order.source === "SHORTCUT") tags.push(["PELO ATALHO", "border border-amber-600 text-amber-300"])
  if (order.pickup) tags.push(["RETIRADA", "bg-stone-700 text-stone-50"])
  if (order.paid) tags.push(["PAGO", "bg-green-900 text-green-200"])
  if (noPayment) tags.push(["Sem pagamento", "bg-red-950 text-red-300"])
  if (!order.pickup && order.addressNeedsCheck) tags.push(["Confirmar endereço", "bg-orange-950 text-orange-300"])
  if (nothingToFry) tags.push(["Nada para fritar", "bg-stone-800 text-stone-200"])
  if (tags.length === 0 && !badge) return null
  return (
    <div className="flex flex-wrap gap-2">
      {tags.map(([label, cls]) => (
        <Tag key={label} className={cls}>
          {label}
        </Tag>
      ))}
      {badge && (
        <Tag className={PRINT_TONES[badge.tone]}>
          <Printer size={12} strokeWidth={2.6} aria-hidden="true" /> {badge.label}
        </Tag>
      )}
    </div>
  )
}

function StageButtons({
  order,
  busy,
  run,
}: {
  order: QueueOrder
  busy: OrderAction | null
  run: (a: OrderAction) => void
}) {
  const disabled = busy !== null
  if (order.stage === "QUEUED") {
    return (
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => run("pin")}
          disabled={disabled}
          aria-pressed={order.pinned}
          className={`${btnBig} ${order.pinned ? "border border-orange-700 bg-orange-950 text-orange-200" : btnOutline}`}
        >
          {order.pinned ? (
            <>
              <Undo2 size={18} aria-hidden="true" /> Voltar à ordem
            </>
          ) : (
            <>
              <ArrowUp size={18} strokeWidth={2.4} aria-hidden="true" /> Fritar agora
            </>
          )}
        </button>
        <button
          type="button"
          onClick={() => run("ready")}
          disabled={disabled || order.altered}
          className={order.altered ? btnPrimaryBlocked : btnPrimary}
        >
          {order.altered ? (
            "Veja a mudança primeiro"
          ) : (
            <>
              <Check size={22} strokeWidth={2.8} aria-hidden="true" /> {busy === "ready" ? "Salvando…" : "Pronto"}
            </>
          )}
        </button>
      </div>
    )
  }
  if (order.stage === "READY") {
    return (
      <div className="flex gap-3">
        <button type="button" onClick={() => run("unready")} disabled={disabled} className={`${btnBig} ${btnOutline} flex-1`}>
          <Undo2 size={18} aria-hidden="true" /> Voltar para a fila
        </button>
        {order.pickup && (
          <button type="button" onClick={() => run("dispatch")} disabled={disabled} className={btnPrimary}>
            <Check size={22} strokeWidth={2.8} aria-hidden="true" /> Retirado
          </button>
        )}
      </div>
    )
  }
  if (order.stage === "OUT") {
    return (
      <button type="button" onClick={() => run("undispatch")} disabled={disabled} className={`${btnBig} ${btnOutline}`}>
        <Undo2 size={18} aria-hidden="true" /> Não saiu
      </button>
    )
  }
  return null
}
