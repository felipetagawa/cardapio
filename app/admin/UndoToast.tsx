"use client"

import { useEffect, useRef, useState } from "react"

type Props = {
  message: string
  /** Sem `onUndo`, o aviso aparece sem o botão "Desfazer". */
  onUndo?: () => Promise<void> | void
  onClose: () => void
  durationMs?: number
}

// Aviso com "Desfazer", preso acima da barra de baixo do painel.
// Use `key` diferente a cada aviso novo para o tempo recomeçar.
export function UndoToast({ message, onUndo, onClose, durationMs = 10_000 }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Em refs: quem usa costuma passar funções novas a cada renderização (a fila renderiza a cada
  // consulta), e o tempo não pode recomeçar por isso.
  const callbacks = useRef({ onUndo, onClose })
  callbacks.current = { onUndo, onClose }

  useEffect(() => {
    if (busy) return
    const timer = setTimeout(() => callbacks.current.onClose(), error ? 5000 : durationMs)
    return () => clearTimeout(timer)
  }, [busy, error, durationMs])

  const undo = async () => {
    setBusy(true)
    try {
      await callbacks.current.onUndo?.()
      callbacks.current.onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não deu para desfazer")
      setBusy(false)
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-stone-700 bg-stone-100 py-2 pl-4 pr-2 text-stone-900 shadow-2xl"
      style={{ bottom: "calc(var(--admin-bottom, 0px) + 12px)" }}
    >
      <span className="flex-1 text-[17px] font-bold leading-tight">{error ?? message}</span>
      {!error && onUndo && (
        <button
          type="button"
          onClick={undo}
          disabled={busy}
          className="min-h-[52px] rounded-xl bg-stone-900 px-5 text-[17px] font-extrabold text-orange-400 disabled:opacity-60"
        >
          {busy ? "Desfazendo…" : "Desfazer"}
        </button>
      )}
    </div>
  )
}
