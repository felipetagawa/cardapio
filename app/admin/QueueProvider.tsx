"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { QUEUE_POLL_MS } from "@/lib/config"
import { ACTIVE_STAGES } from "@/lib/domain/stage"
import type { OrderAction, QueueOrder } from "@/lib/orders/types"
// Só o tipo: admin.ts usa o Prisma e não pode ir para o navegador.
import type { PrinterStatus } from "@/lib/printing/admin"
import type { HeldPrint } from "@/lib/shortcut/panel"
import { shouldChime } from "./fila/queueView"
import { playChime } from "./chime"

type QueueState = {
  orders: QueueOrder[]
  isOpen: boolean
  online: boolean
  loaded: boolean
  /** Situação da estação de impressão, que vem junto com a fila; null até a primeira resposta. */
  printer: PrinterStatus | null
  /** Conversas do WhatsApp esperando um toque; null: WhatsApp desligado. */
  conversationsWaiting: number | null
  /** Prints do atalho que não viraram pedido, para a faixa acima da fila. */
  heldPrints: HeldPrint[]
  /** Tira da faixa um print que acabou de ser lançado ou descartado. */
  removeHeld(id: number): void
  refresh(): Promise<void>
  act(id: number, action: OrderAction): Promise<void>
  /** Põe na lista um pedido que acabou de ser gravado, sem esperar a próxima consulta. */
  upsert(order: QueueOrder): void
}

const QueueContext = createContext<QueueState | null>(null)

const FAILURES_BEFORE_OFFLINE = 2
export const REQUEST_TIMEOUT_MS = 8000

export function timeoutSignal(ms: number): AbortSignal {
  const controller = new AbortController()
  setTimeout(() => controller.abort(), ms)
  return controller.signal
}

export function goToLogin() {
  window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`
}

export async function errorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown }
    if (typeof body.error === "string" && body.error) return body.error
  } catch {}
  return "Não deu certo. Tente de novo"
}

export function QueueProvider({ children }: { children: React.ReactNode }) {
  const [orders, setOrders] = useState<QueueOrder[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [online, setOnline] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [printer, setPrinter] = useState<PrinterStatus | null>(null)
  const [conversationsWaiting, setConversationsWaiting] = useState<number | null>(null)
  const lastWaiting = useRef<number | null>(null)
  const [heldPrints, setHeldPrints] = useState<HeldPrint[]>([])

  const lastOrders = useRef<QueueOrder[] | null>(null)
  const failures = useRef(0)
  const inFlight = useRef<Promise<void> | null>(null)
  // Uma resposta de consulta que começou antes de uma ação é velha: descarta.
  const mutations = useRef(0)

  const applyOrders = useCallback((next: QueueOrder[]) => {
    lastOrders.current = next
    setOrders(next)
  }, [])

  const upsert = useCallback(
    (order: QueueOrder) => {
      mutations.current += 1
      const rest = (lastOrders.current ?? []).filter((o) => o.id !== order.id)
      applyOrders(ACTIVE_STAGES.includes(order.stage) ? [...rest, order] : rest)
    },
    [applyOrders]
  )

  const removeHeld = useCallback((id: number) => {
    mutations.current += 1
    setHeldPrints((rows) => rows.filter((r) => r.id !== id))
  }, [])

  const refresh = useCallback((): Promise<void> => {
    if (inFlight.current) return inFlight.current
    const startedAt = mutations.current
    const run = (async () => {
      try {
        const res = await fetch("/api/admin/queue", {
          cache: "no-store",
          signal: timeoutSignal(REQUEST_TIMEOUT_MS),
        })
        if (res.status === 401) return goToLogin()
        if (!res.ok) throw new Error(`queue ${res.status}`)
        const body = (await res.json()) as {
          orders: QueueOrder[]
          isOpen: boolean
          printer?: PrinterStatus
          conversationsWaiting?: number | null
          heldPrints?: HeldPrint[]
        }
        failures.current = 0
        setOnline(true)
        setIsOpen(body.isOpen)
        setPrinter(body.printer ?? null)
        const waiting = body.conversationsWaiting ?? null
        setConversationsWaiting(waiting)
        // Mais uma conversa esperando você toca o mesmo som de pedido novo.
        if (waiting !== null && lastWaiting.current !== null && waiting > lastWaiting.current) playChime()
        lastWaiting.current = waiting
        setLoaded(true)
        if (startedAt !== mutations.current) return
        setHeldPrints(body.heldPrints ?? [])
        if (shouldChime(lastOrders.current, body.orders)) playChime()
        applyOrders(body.orders)
      } catch {
        failures.current += 1
        if (failures.current >= FAILURES_BEFORE_OFFLINE) setOnline(false)
      } finally {
        inFlight.current = null
      }
    })()
    inFlight.current = run
    return run
  }, [applyOrders])

  const act = useCallback(
    async (id: number, action: OrderAction): Promise<void> => {
      mutations.current += 1
      let res: Response
      try {
        res = await fetch(`/api/admin/orders/${id}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
          signal: timeoutSignal(REQUEST_TIMEOUT_MS),
        })
      } catch {
        throw new Error("Sem conexão – tente de novo")
      }
      if (res.status === 401) {
        goToLogin()
        throw new Error("Faça login de novo")
      }
      if (!res.ok) {
        const message = await errorMessage(res)
        void refresh()
        throw new Error(message)
      }
      const { order } = (await res.json()) as { order: QueueOrder }
      // A consulta que estava no ar durante a ação pode trazer a lista de antes dela.
      upsert(order)
    },
    [upsert, refresh]
  )

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false

    const loop = async () => {
      clearTimeout(timer)
      if (document.hidden) return
      await refresh()
      clearTimeout(timer)
      if (!stopped && !document.hidden) timer = setTimeout(loop, QUEUE_POLL_MS)
    }
    const onVisibility = () => {
      if (document.hidden) clearTimeout(timer)
      else void loop()
    }
    const onOnline = () => void loop()

    void loop()
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("online", onOnline)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("online", onOnline)
    }
  }, [refresh])

  const value = useMemo(
    () => ({ orders, isOpen, online, loaded, printer, conversationsWaiting, heldPrints, removeHeld, refresh, act, upsert }),
    [orders, isOpen, online, loaded, printer, conversationsWaiting, heldPrints, removeHeld, refresh, act, upsert]
  )
  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>
}

export function useQueue(): QueueState {
  const value = useContext(QueueContext)
  if (!value) throw new Error("useQueue precisa estar dentro do QueueProvider")
  return value
}
