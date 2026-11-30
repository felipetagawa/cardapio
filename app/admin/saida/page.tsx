"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useState } from "react"
import { ArrowDown, ArrowLeft, Bike, Check, CreditCard, Coins, MapPin, MessageCircle, Undo2, X } from "lucide-react"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import { changeToBring } from "@/lib/domain/pricing"
import { onTheWayMessage, waLink } from "@/lib/domain/whatsapp"
import type { QueueOrder } from "@/lib/orders/types"
import { useQueue } from "../QueueProvider"
import { UndoToast } from "../UndoToast"
import { earlierDayLabel } from "../fila/queueView"
import { brlShort, dispatchList, joinNumbers, leavingState, mapsLink, selectionSummary, type DispatchRow } from "./dispatch"
import { SaidaMap } from "./SaidaMap"
import { useSteadyValue } from "./useSteadyValue"

// Depois de um toque, nada muda de lugar por 1,2 s sem um novo toque (ver useSteadyValue).
const QUIET_MS = 1200
const MESSAGE_MS = 6000
const REQUEST_TIMEOUT_MS = 8000

type Message = { text: string; tone: "error" | "info"; key: number }
type OutAction = "deliver" | "undispatch"

async function errorText(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown }
    if (typeof body.error === "string" && body.error) return body.error
  } catch {}
  return "Não deu certo. Tente de novo"
}

function itemsText(o: QueueOrder): string | null {
  const n = o.items.reduce((sum, i) => sum + i.quantity, 0)
  return n === 0 ? null : n === 1 ? "1 item" : `${n} itens`
}

function Place({ order }: { order: QueueOrder }) {
  return (
    <span className="text-[16px] leading-snug text-stone-100">
      {order.neighborhood && <b>{order.neighborhood} · </b>}
      {order.address || <span className="text-orange-300">sem endereço</span>}
    </span>
  )
}

function Payment({ order }: { order: QueueOrder }) {
  const change = order.paymentMethod === "DINHEIRO" && !order.paid ? changeToBring(order.total, order.changeFor) : null
  return (
    <>
      <span className="whitespace-nowrap">{formatBRL(order.total)}</span> ·{" "}
      {order.paymentMethod ? paymentLabel(order.paymentMethod) : <b className="text-red-300">sem pagamento</b>}
      {order.paid && <b className="text-green-300"> · pago</b>}
      {change !== null && change > 0 && <b className="whitespace-nowrap text-orange-300"> · troco {brlShort(change)}</b>}
    </>
  )
}

export default function SaidaPage() {
  const { orders, loaded, act, upsert, refresh } = useQueue()
  const [nowMs, setNowMs] = useState(0)
  const [selected, setSelected] = useState<number[]>([])
  const [sending, setSending] = useState(false)
  // Pedidos da última saída: o rodapé mostra "Avisar #15" para cada um.
  const [leaving, setLeaving] = useState<number[] | null>(null)
  const [notified, setNotified] = useState<Set<number>>(() => new Set())
  const [outBusy, setOutBusy] = useState<{ id: number; action: OutAction } | null>(null)
  const [outDone, setOutDone] = useState<Map<number, OutAction>>(() => new Map())
  const [message, setMessage] = useState<Message | null>(null)
  // "Entregue" tocado: 10 s para desfazer.
  const [delivered, setDelivered] = useState<{ key: number; order: QueueOrder } | null>(null)

  useEffect(() => {
    setNowMs(Date.now())
    const timer = setInterval(() => setNowMs(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => setNowMs(Date.now()), [orders])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), MESSAGE_MS)
    return () => clearTimeout(timer)
  }, [message])

  const live = useMemo(() => ({ orders, nowMs }), [orders, nowMs])
  const steady = useSteadyValue(live, QUIET_MS)

  const rows = useMemo(() => dispatchList(steady.orders, selected, steady.nowMs), [steady, selected])
  const chosen = rows.filter((r) => r.selectable && selected.includes(r.order.id))
  const chosenIds = new Set(chosen.map((r) => r.order.id))
  const others = rows.slice(chosen.length)
  const out = steady.orders
    .filter((o) => o.stage === "OUT" && !o.pickup)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id)
  // Saiu, mas a lista ainda não trocou (espera o dedo parar): o botão fica "Saiu" e nada é marcável.
  const { settling, out: leftNow } = leavingState(leaving, orders, steady.orders)

  // Tira da seleção o que deixou de estar pronto (saiu, voltou para a cozinha, foi cancelado).
  useEffect(() => {
    const ready = new Set(steady.orders.filter((o) => o.stage === "READY").map((o) => o.id))
    setSelected((sel) => (sel.every((id) => ready.has(id)) ? sel : sel.filter((id) => ready.has(id))))
    const outIds = new Set(steady.orders.filter((o) => o.stage === "OUT").map((o) => o.id))
    setOutDone((done) => {
      if ([...done.keys()].every((id) => outIds.has(id))) return done
      return new Map([...done].filter(([id]) => outIds.has(id)))
    })
  }, [steady])

  const say = (text: string, tone: Message["tone"]) => setMessage({ text, tone, key: Date.now() })

  const toggle = useCallback(
    (row: DispatchRow) => {
      if (sending || settling) return
      if (!row.selectable) {
        setMessage({ text: `O #${row.order.number} ainda está na cozinha. Dá para marcar quando ficar pronto.`, tone: "info", key: Date.now() })
        return
      }
      setMessage(null)
      setLeaving(null)
      const id = row.order.id
      setSelected((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]))
    },
    [sending, settling]
  )

  const dispatch = async () => {
    const ids = chosen.map((r) => r.order.id)
    if (ids.length === 0 || sending) return
    setSending(true)
    setMessage(null)
    // Como na fila: sem resposta em 8 s, desiste (AbortSignal.timeout não existe em iPhone antigo).
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    let accepted = false
    try {
      const res = await fetch("/api/admin/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderIds: ids }),
        signal: controller.signal,
      })
      if (res.status === 401) {
        window.location.href = `/login?next=${encodeURIComponent("/admin/saida")}`
        return
      }
      if (!res.ok) {
        // Recusado (algum deixou de estar pronto): mostra o motivo e busca a fila de novo.
        say(await errorText(res), "error")
        void refresh()
        return
      }
      accepted = true
      setLeaving(ids)
      const body = (await res.json()) as { orders: QueueOrder[] }
      body.orders.forEach(upsert)
    } catch {
      // A saída pode ter sido gravada e só a resposta falhou: a fila de novo mostra o que valeu.
      void refresh()
      if (!accepted) say("Sem conexão – tente de novo", "error")
    } finally {
      clearTimeout(timer)
      setSending(false)
    }
  }

  const runOut = async (order: QueueOrder, action: OutAction) => {
    if (outBusy) return
    setOutBusy({ id: order.id, action })
    setMessage(null)
    try {
      await act(order.id, action)
      setOutDone((done) => new Map(done).set(order.id, action))
      if (action === "deliver") setDelivered({ key: Date.now(), order })
    } catch (e) {
      say(e instanceof Error ? e.message : "Não deu certo. Tente de novo", "error")
    } finally {
      setOutBusy(null)
    }
  }

  const markNotified = (id: number) => setNotified((s) => new Set(s).add(id))

  const undoDeliver = async (order: QueueOrder) => {
    await act(order.id, "undeliver")
    setOutDone((done) => {
      const next = new Map(done)
      next.delete(order.id)
      return next
    })
  }
  const closeDelivered = useCallback(() => setDelivered(null), [])

  return (
    // O aviso "Desfazer" fica acima do rodapé fixo da Saída (148 px), não em cima dele.
    <div className="flex flex-col" style={{ ["--admin-bottom" as string]: "calc(var(--admin-nav-h) + 148px)" }}>
      <header className="flex flex-col gap-2 border-b border-stone-800 px-4 pb-3 pt-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin"
            aria-label="Voltar para a fila"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-stone-700 text-stone-100"
          >
            <ArrowLeft size={20} strokeWidth={2.2} aria-hidden="true" />
          </Link>
          <h1 className="text-[24px] font-extrabold leading-tight">Sair para entregar</h1>
        </div>
        <p className="text-[15px] leading-snug text-stone-300">
          Você escolhe. O mapa mostra onde está cada pedido, o que já está pronto e quem espera há mais tempo.
        </p>
      </header>

      <main className="flex flex-col gap-3 px-4 pt-4" style={{ paddingBottom: 176 }}>
        {out.length > 0 && (
          // A seção "Na rua" fica no fim, para o mapa e a lista não descerem; este atalho leva até ela.
          <a
            href="#na-rua"
            className="flex min-h-[52px] items-center gap-2.5 rounded-2xl border border-sky-800 bg-sky-950 px-4 text-sky-100"
          >
            <Bike size={20} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[16px] font-bold">
              Na rua: {joinNumbers(out.map((o) => o.number))}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[15px] font-bold text-sky-300">
              Ver <ArrowDown size={16} strokeWidth={2.4} aria-hidden="true" />
            </span>
          </a>
        )}

        <SaidaMap rows={rows} selected={chosenIds} onToggle={toggle} />

        {!loaded ? (
          <p className="py-8 text-center text-[17px] text-stone-400">Carregando a fila…</p>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-[17px] text-stone-400">Nenhum pedido de entrega esperando para sair.</p>
        ) : (
          <>
            {chosen.length > 0 && (
              <>
                <h2 className="mt-2 text-[13px] font-bold uppercase tracking-wider text-stone-400">Vai levar</h2>
                {chosen.map((row) => (
                  <Row key={row.order.id} row={row} selected onToggle={toggle} />
                ))}
              </>
            )}
            {others.length > 0 && (
              <>
                <h2 className="mt-2 text-[13px] font-bold uppercase tracking-wider text-stone-400">
                  {chosen.length > 0 ? "Os outros, do mais perto ao mais longe" : "Esperando para sair · mais antigo primeiro"}
                </h2>
                {others.map((row) => (
                  <Row key={row.order.id} row={row} selected={false} onToggle={toggle} />
                ))}
              </>
            )}
          </>
        )}

        {out.length > 0 && (
          <section id="na-rua" aria-labelledby="na-rua-titulo" className="mt-4 flex scroll-mt-24 flex-col gap-3">
            <h2 id="na-rua-titulo" className="text-[13px] font-bold uppercase tracking-wider text-stone-400">
              Na rua
            </h2>
            {out.map((order) => (
              <OutCard
                key={order.id}
                order={order}
                fromDay={earlierDayLabel(order, steady.nowMs)}
                busy={outBusy?.id === order.id ? outBusy.action : null}
                done={outDone.get(order.id) ?? null}
                locked={outBusy !== null}
                notified={notified.has(order.id)}
                onNotify={() => markNotified(order.id)}
                onAction={(action) => runOut(order, action)}
              />
            ))}
          </section>
        )}
      </main>

      <Footer
        chosen={chosen.map((r) => r.order)}
        sending={sending}
        settling={settling}
        leftNow={leftNow}
        notified={notified}
        message={message}
        nowMs={steady.nowMs}
        onDispatch={dispatch}
        onNotify={markNotified}
        onCloseLeaving={() => setLeaving(null)}
      />

      {delivered && (
        <UndoToast
          key={delivered.key}
          message={`#${delivered.order.number} entregue`}
          onUndo={() => undoDeliver(delivered.order)}
          onClose={closeDelivered}
        />
      )}
    </div>
  )
}

function DayTag({ day }: { day: string }) {
  return (
    <span className="rounded-md border border-red-700 px-2 py-0.5 text-[12px] font-extrabold tracking-wide text-red-300">DE {day}</span>
  )
}

// Sem ponto no mapa ou fora de José Bonifácio: confirmar com o cliente antes de sair.
function CheckAddressTag() {
  return (
    <span className="rounded-md bg-orange-950 px-2 py-0.5 text-[12px] font-extrabold tracking-wide text-orange-300">Confirmar endereço</span>
  )
}

function Row({ row, selected, onToggle }: { row: DispatchRow; selected: boolean; onToggle: (row: DispatchRow) => void }) {
  const { order, selectable, late, minutes, distanceLabel, nearOf, fromDay } = row
  // Pedido que sobrou de outro dia: a data no lugar dos minutos.
  const age = fromDay ? `desde ${fromDay}` : `${minutes} min`
  const noPoint = order.lat === null || order.lng === null
  const items = itemsText(order)
  const frame = selected
    ? "border-2 border-orange-500 bg-stone-900"
    : !selectable
      ? "border border-dashed border-stone-600 bg-transparent"
      : late
        ? "border border-red-800 bg-stone-900"
        : "border border-stone-800 bg-stone-900"
  const box = selected
    ? "bg-orange-500 text-stone-900"
    : selectable
      ? "border-2 border-stone-500"
      : "border-2 border-dashed border-stone-600"

  return (
    <button
      type="button"
      onClick={() => onToggle(row)}
      aria-pressed={selectable ? selected : undefined}
      aria-disabled={selectable ? undefined : true}
      aria-label={`Pedido ${order.number}${fromDay ? ` de ${fromDay}` : ""}${selectable ? "" : ", na cozinha"}${late ? `, atrasado ${age}` : ""}`}
      className={`flex w-full gap-3 rounded-2xl p-3 text-left ${frame}`}
    >
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${box}`} aria-hidden="true">
        {selected && <Check size={24} strokeWidth={3} />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        {late && (
          <span className="self-start rounded-md bg-red-600 px-2 py-0.5 text-[14px] font-extrabold tracking-wide text-white">
            ATRASADO {age}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={`text-[26px] font-extrabold leading-none ${selectable ? "text-stone-50" : "text-stone-300"}`}>
            #{order.number}
          </span>
          {fromDay && <DayTag day={fromDay} />}
          {!selected &&
            (selectable ? (
              <span className="rounded-md border border-sky-700 px-2 py-0.5 text-[12px] font-extrabold tracking-wide text-sky-300">PRONTO</span>
            ) : (
              <span className="rounded-md bg-stone-800 px-2 py-0.5 text-[12px] font-extrabold tracking-wide text-stone-200">NA COZINHA</span>
            ))}
          {order.addressNeedsCheck && <CheckAddressTag />}
          <span className="ml-auto text-right">
            {distanceLabel ? (
              <>
                <b className="text-[19px] font-extrabold text-sky-300">{distanceLabel}</b>
                <span className="text-[13px] text-stone-400"> do #{nearOf}</span>
              </>
            ) : noPoint ? (
              <span className="text-[13px] text-stone-400">sem ponto no mapa</span>
            ) : selected && !late ? (
              <span className="text-[15px] font-bold text-stone-400">{age}</span>
            ) : null}
          </span>
        </span>
        <Place order={order} />
        <span className="text-[15px] leading-snug text-stone-300">
          {selectable ? (
            <>
              {items && `${items} · `}
              <Payment order={order} />
              {!selected && !late && ` · ${age}`}
            </>
          ) : (
            <>
              {late ? "Na cozinha" : fromDay ? `Na cozinha desde ${fromDay}` : `Na cozinha há ${minutes} min`}
              {items && ` · ${items}`} · <span className="whitespace-nowrap">{formatBRL(order.total)}</span>
            </>
          )}
        </span>
      </span>
    </button>
  )
}

const actionBtn = "flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-3 text-[16px] font-bold disabled:opacity-60"

function OutCard({
  order,
  fromDay,
  busy,
  done,
  locked,
  notified,
  onNotify,
  onAction,
}: {
  order: QueueOrder
  fromDay: string | null
  busy: OutAction | null
  done: OutAction | null
  locked: boolean
  notified: boolean
  onNotify: () => void
  onAction: (action: OutAction) => void
}) {
  const disabled = locked || done !== null
  return (
    <article className="flex flex-col gap-2.5 rounded-2xl border border-sky-900 bg-stone-900 p-3" aria-label={`Pedido ${order.number}, na rua`}>
      <div className="flex items-center gap-2">
        <span className="text-[26px] font-extrabold leading-none">#{order.number}</span>
        {fromDay && <DayTag day={fromDay} />}
        <span className="rounded-md bg-sky-950 px-2 py-0.5 text-[12px] font-extrabold tracking-wide text-sky-200">NA RUA</span>
        {order.addressNeedsCheck && <CheckAddressTag />}
        {order.customerName && <span className="ml-auto truncate text-[15px] text-stone-300">{order.customerName}</span>}
      </div>
      <Place order={order} />
      <span className="text-[15px] text-stone-300">
        <Payment order={order} />
      </span>
      <div className="grid grid-cols-2 gap-2">
        <NotifyLink order={order} fromDay={fromDay} notified={notified} onNotify={onNotify} className={actionBtn} />
        <a
          href={mapsLink(order)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-[52px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-700 px-2 text-[15px] font-bold text-stone-100"
        >
          <MapPin size={18} className="shrink-0" aria-hidden="true" /> Abrir no Maps
        </a>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onAction("deliver")}
          disabled={disabled}
          className={`${actionBtn} flex-1 bg-orange-500 text-[18px] font-extrabold text-stone-900`}
        >
          <Check size={20} strokeWidth={2.8} aria-hidden="true" />
          {done === "deliver" ? "Entregue ✓" : busy === "deliver" ? "Salvando…" : "Entregue"}
        </button>
        <button
          type="button"
          onClick={() => onAction("undispatch")}
          disabled={disabled}
          className={`${actionBtn} border border-stone-700 text-stone-200`}
        >
          <Undo2 size={18} aria-hidden="true" />
          {done === "undispatch" ? "Voltou ✓" : busy === "undispatch" ? "Voltando…" : "Não saiu"}
        </button>
      </div>
    </article>
  )
}

function NotifyLink({
  order,
  fromDay,
  notified,
  onNotify,
  className,
}: {
  order: QueueOrder
  fromDay: string | null
  notified: boolean
  onNotify: () => void
  className: string
}) {
  // Só abre a conversa com a mensagem pronta; quem envia é a pessoa, tocando em enviar.
  return (
    <a
      href={waLink(order.customerPhone, onTheWayMessage(order))}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onNotify}
      className={`${className} ${notified ? "border border-green-800 text-green-300" : "bg-green-600 text-white"}`}
    >
      {notified ? <Check size={18} strokeWidth={2.6} aria-hidden="true" /> : <MessageCircle size={18} aria-hidden="true" />}
      Avisar #{order.number}
      {fromDay && <span className="text-[13px] font-bold opacity-80">de {fromDay}</span>}
    </a>
  )
}

function Footer({
  chosen,
  sending,
  settling,
  leftNow,
  notified,
  message,
  nowMs,
  onDispatch,
  onNotify,
  onCloseLeaving,
}: {
  chosen: QueueOrder[]
  sending: boolean
  settling: boolean
  leftNow: QueueOrder[]
  notified: Set<number>
  message: Message | null
  nowMs: number
  onDispatch: () => void
  onNotify: (id: number) => void
  onCloseLeaving: () => void
}) {
  const summary = selectionSummary(chosen)
  const notifying = !settling && leftNow.length > 0 && chosen.length === 0
  const extras = [
    summary.changeTotal > 0 && (
      <span key="change" className="inline-flex items-center gap-1 text-orange-300">
        <Coins size={16} aria-hidden="true" /> levar {brlShort(summary.changeTotal)} de troco
      </span>
    ),
    summary.needsCardMachine && (
      <span key="card" className="inline-flex items-center gap-1 text-sky-300">
        <CreditCard size={16} aria-hidden="true" /> levar maquininha
      </span>
    ),
  ].filter(Boolean)

  // Altura fixa em tudo: o rodapé nunca muda de tamanho, só de texto.
  return (
    <div className="fixed inset-x-0 z-30 border-t border-stone-800 bg-stone-950 px-4 py-3" style={{ bottom: "var(--admin-nav-h)" }}>
      <div className="mx-auto flex max-w-xl flex-col gap-2">
        <div className="flex h-[54px] items-center gap-3">
          {message ? (
            <p
              key={message.key}
              role={message.tone === "error" ? "alert" : "status"}
              className={`line-clamp-2 flex-1 text-[16px] font-bold leading-tight ${message.tone === "error" ? "text-red-300" : "text-stone-200"}`}
            >
              {message.text}
            </p>
          ) : notifying ? (
            <>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[17px] font-bold">Saiu com {joinNumbers(leftNow.map((o) => o.number))}</span>
                <span className="truncate text-[15px] text-stone-300">Avise cada cliente no WhatsApp</span>
              </div>
              <button
                type="button"
                onClick={onCloseLeaving}
                className="flex h-12 shrink-0 items-center gap-1.5 rounded-xl border border-stone-700 px-3 text-[16px] font-bold text-stone-200"
              >
                <X size={18} aria-hidden="true" /> Fechar
              </button>
            </>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col">
              <span className={`truncate text-[17px] font-bold ${chosen.length ? "" : "text-stone-400"}`}>
                {chosen.length ? `Levando ${joinNumbers(chosen.map((o) => o.number))}` : "Nada marcado"}
              </span>
              <span className="flex gap-3 truncate text-[15px] font-bold">
                {chosen.length === 0 ? (
                  <span className="font-normal text-stone-400">Toque nos pedidos prontos que vai levar</span>
                ) : extras.length > 0 ? (
                  extras
                ) : (
                  <span className="text-stone-400">sem troco</span>
                )}
              </span>
            </div>
          )}
        </div>

        {notifying ? (
          <div className="flex h-[60px] gap-2 overflow-x-auto">
            {leftNow.map((order) => (
              <NotifyLink
                key={order.id}
                order={order}
                fromDay={earlierDayLabel(order, nowMs)}
                notified={notified.has(order.id)}
                onNotify={() => onNotify(order.id)}
                className="flex min-w-[124px] flex-1 items-center justify-center gap-2 rounded-2xl px-3 text-[18px] font-extrabold"
              />
            ))}
          </div>
        ) : (
          <button
            type="button"
            onClick={onDispatch}
            disabled={chosen.length === 0 || sending || settling}
            className={`h-[60px] rounded-2xl text-[20px] font-extrabold ${
              settling
                ? "bg-stone-800 text-green-300"
                : chosen.length === 0
                  ? "bg-stone-800 text-stone-400"
                  : "bg-orange-500 text-stone-900 disabled:opacity-60"
            }`}
          >
            {settling
              ? "Saiu ✓"
              : sending
                ? "Saindo…"
                : chosen.length === 0
                  ? "Marque os pedidos"
                  : `Saí com ${chosen.length} ${chosen.length === 1 ? "pedido" : "pedidos"}`}
          </button>
        )}
      </div>
    </div>
  )
}
