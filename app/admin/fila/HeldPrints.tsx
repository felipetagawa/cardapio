"use client"

import Link from "next/link"
import { useState } from "react"
import type { HeldPrint } from "@/lib/shortcut/panel"
import { errorMessage, goToLogin, REQUEST_TIMEOUT_MS, timeoutSignal, useQueue } from "../QueueProvider"
import { heldSentence } from "./heldView"

const button = "flex min-h-[48px] items-center justify-center rounded-xl px-4 text-[16px] font-extrabold disabled:opacity-60"

/** Prints do atalho que alguém precisa ver. Fica acima da fila, em qualquer filtro. */
export function HeldPrints() {
  const { heldPrints, removeHeld } = useQueue()
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (heldPrints.length === 0) return null

  const discard = async (p: HeldPrint) => {
    const { id } = p
    if (busy !== null) return
    // Num recado não há pedido para perder.
    if (!p.note && !window.confirm("Descartar esse print? Ele sai da faixa sem virar pedido.")) return
    setBusy(id)
    setError(null)
    try {
      let res: Response
      try {
        res = await fetch(`/api/admin/atalho/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "discard" }),
          signal: timeoutSignal(REQUEST_TIMEOUT_MS),
        })
      } catch {
        throw new Error("Sem conexão – tente de novo")
      }
      if (res.status === 401) return goToLogin()
      if (!res.ok) throw new Error(await errorMessage(res))
      removeHeld(id)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não deu certo. Tente de novo")
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-label="Prints do atalho para conferir" className="flex flex-col rounded-2xl border border-amber-600 bg-amber-950 text-amber-100">
      <h2 className="px-4 pt-3 text-[13px] font-bold uppercase tracking-wider text-amber-300">Prints para ver · {heldPrints.length}</h2>
      <ul className="flex flex-col divide-y divide-amber-800">
        {heldPrints.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 px-4 py-3">
            <p className="break-words text-[17px] font-bold leading-snug">{heldSentence(p)}</p>
            <div className="flex gap-2">
              {!p.failed && !p.note && (
                <Link href={`/admin/pedido/novo?print=${p.id}`} className={`${button} flex-1 bg-amber-400 text-amber-950`}>
                  Abrir
                </Link>
              )}
              <button
                type="button"
                onClick={() => void discard(p)}
                disabled={busy !== null}
                className={`${button} ml-auto border border-amber-700 text-amber-100`}
              >
                {p.note ? "OK, vi" : "Descartar"}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mx-4 mb-3 rounded-xl bg-red-950 px-3 py-2 text-[16px] font-bold text-red-200">
          {error}
        </p>
      )}
    </section>
  )
}
