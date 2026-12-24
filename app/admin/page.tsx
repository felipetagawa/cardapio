"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useState } from "react"
import { ArrowRight, Plus } from "lucide-react"
import { TIME_ZONE } from "@/lib/config"
import type { Stage } from "@/lib/domain/stage"
import type { QueueOrder } from "@/lib/orders/types"
import { useNotice } from "./AdminShell"
import { useQueue } from "./QueueProvider"
import { UndoToast } from "./UndoToast"
import { HeldPrints } from "./fila/HeldPrints"
import { QueueCard, type UndoableAction } from "./fila/QueueCard"
import { StoreToggle } from "./fila/StoreToggle"
import { filterAndSort, type QueueFilter } from "./fila/queueView"

const FILTERS: { id: QueueFilter; label: string }[] = [
  { id: "all", label: "Tudo" },
  { id: "fry", label: "Fritar" },
  { id: "ready", label: "Prontos" },
  { id: "out", label: "Na rua" },
]

const SECTION_TITLES: Partial<Record<Stage, string>> = {
  DRAFT: "Faltando informação · não fritar ainda",
  QUEUED: "Fritar · mais antigo primeiro",
  READY: "Prontos",
  OUT: "Na rua",
}

const headerFmt = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
})

function headerTime(ms: number) {
  const parts = headerFmt.formatToParts(new Date(ms))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ""
  const weekday = get("weekday").replace("-feira", "")
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} · ${get("hour")}:${get("minute")}`
}

type Toast = { key: number; order: QueueOrder; action: UndoableAction }

// "Pronto" volta para a fila; "Retirado" volta a pronto.
const UNDO: Record<UndoableAction, { label: string; undo: "unready" | "unpickup" }> = {
  ready: { label: "pronto", undo: "unready" },
  dispatch: { label: "retirado", undo: "unpickup" },
}

export default function QueuePage() {
  const { orders, loaded, act } = useQueue()
  const [filter, setFilter] = useState<QueueFilter>("all")
  const [nowMs, setNowMs] = useState<number | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const { notice, clearNotice } = useNotice()

  useEffect(() => {
    setNowMs(Date.now())
    const timer = setInterval(() => setNowMs(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  // A lista muda a cada consulta; o relógio dos cards acompanha.
  useEffect(() => setNowMs(Date.now()), [orders])

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.id, filterAndSort(orders, f.id).length])) as Record<QueueFilter, number>,
    [orders]
  )
  const visible = useMemo(() => filterAndSort(orders, filter), [orders, filter])
  const readyToGo = orders.filter((o) => o.stage === "READY" && !o.pickup).length

  const onDone = useCallback(
    (order: QueueOrder, action: UndoableAction) => {
      clearNotice()
      setToast({ key: Date.now(), order, action })
    },
    [clearNotice]
  )
  const closeToast = useCallback(() => setToast(null), [])
  // Aviso deixado pelo Lançar ("Pedido #23 na fila"): conta os 10 s desde que o pedido foi gravado.
  const noticeMs = useMemo(() => (notice ? notice.expiresAt - Date.now() : 0), [notice])
  const undoNotice = notice?.undoOrderId
  const undoNew = useCallback(() => (undoNotice ? act(undoNotice, "cancel") : undefined), [act, undoNotice])

  return (
    <div
      className="flex flex-col"
      style={{ ["--admin-bottom" as string]: "calc(var(--admin-nav-h) + 80px)" }}
    >
      <header className="flex flex-col gap-3.5 border-b border-stone-800 px-4 pb-3.5 pt-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="h-4 text-[13px] font-medium text-stone-400">{nowMs ? headerTime(nowMs) : ""}</span>
            <h1 className="text-[30px] font-extrabold leading-tight tracking-tight">Fila</h1>
          </div>
          <StoreToggle />
        </div>
        <nav aria-label="Filtrar pedidos" className="grid grid-cols-4 gap-2">
          {FILTERS.map((f) => {
            const active = f.id === filter
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                aria-label={`${f.label} · ${counts[f.id]}`}
                onClick={() => setFilter(f.id)}
                className={`flex min-h-[56px] flex-col items-center justify-center rounded-xl px-1 leading-tight ${
                  active ? "bg-orange-500 text-stone-900" : "border border-stone-700 text-stone-200"
                }`}
              >
                <span className="text-[20px] font-extrabold tabular-nums">{counts[f.id]}</span>
                <span className="text-[14px] font-bold">{f.label}</span>
              </button>
            )
          })}
        </nav>
        {readyToGo > 0 && (
          <Link
            href="/admin/saida"
            className="flex min-h-[56px] items-center gap-2.5 rounded-2xl border border-sky-700 bg-sky-950 px-4 text-sky-100"
          >
            <span className="text-[17px] font-bold">
              {readyToGo} {readyToGo === 1 ? "pronto" : "prontos"}
            </span>
            <span className="ml-auto flex items-center gap-1 text-[16px] font-bold text-sky-300">
              Sair para entregar <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
            </span>
          </Link>
        )}
      </header>

      <main className="flex flex-col gap-3 px-4 pb-6 pt-4">
        <HeldPrints />
        {!loaded ? (
          <p className="py-10 text-center text-[17px] text-stone-400">Carregando a fila…</p>
        ) : visible.length === 0 ? (
          <p className="py-10 text-center text-[17px] text-stone-400">
            {filter === "all" ? "Nenhum pedido na fila." : "Nenhum pedido aqui."}
          </p>
        ) : (
          visible.map((order, i) => {
            const startsSection = filter === "all" && (i === 0 || visible[i - 1].stage !== order.stage)
            return (
              <div key={order.id} className="flex flex-col gap-3">
                {startsSection && (
                  <h2 className={`text-[13px] font-bold uppercase tracking-wider text-stone-400 ${i > 0 ? "mt-3" : ""}`}>
                    {SECTION_TITLES[order.stage]}
                  </h2>
                )}
                <QueueCard order={order} nowMs={nowMs ?? Date.parse(order.createdAt)} onDone={onDone} />
              </div>
            )
          })
        )}
      </main>

      <div
        className="fixed inset-x-0 z-30 border-t border-stone-800 bg-stone-950 px-4 py-3"
        style={{ bottom: "var(--admin-nav-h)" }}
      >
        <Link
          href="/admin/pedido/novo"
          className="mx-auto flex min-h-[56px] max-w-md items-center justify-center gap-2.5 rounded-2xl bg-orange-500 text-[20px] font-extrabold text-stone-900"
        >
          <Plus size={24} strokeWidth={2.8} aria-hidden="true" /> Novo pedido
        </Link>
      </div>
      {/* Espaço para a lista não ficar escondida atrás do "Novo pedido". */}
      <div aria-hidden="true" className="h-20 shrink-0" />

      {!toast && notice && noticeMs > 0 && (
        <UndoToast
          key={notice.key}
          message={notice.message}
          onUndo={notice.undoOrderId ? undoNew : undefined}
          onClose={clearNotice}
          durationMs={noticeMs}
        />
      )}
      {toast && (
        <UndoToast
          key={toast.key}
          message={`#${toast.order.number} ${UNDO[toast.action].label}`}
          onUndo={() => act(toast.order.id, UNDO[toast.action].undo)}
          onClose={closeToast}
        />
      )}
    </div>
  )
}
