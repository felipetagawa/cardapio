"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Trash2 } from "lucide-react"
import { useNotice } from "../AdminShell"
import { useQueue } from "../QueueProvider"

type Props = {
  id: number
  number: number
  /** "row": botão compacto na linha do histórico. "full": botão largo no fim da tela do pedido. */
  variant: "row" | "full"
}

// Apagar de vez (pedido de teste ou lançado errado). Diferente de Cancelar, não fica no histórico.
export function DeleteOrderButton({ id, number, variant }: Props) {
  const router = useRouter()
  const { showNotice } = useNotice()
  const { refresh } = useQueue()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    if (busy) return
    if (!window.confirm(`Apagar o pedido #${number} de vez? Ele some do histórico e não dá para desfazer.`)) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/orders/${id}`, { method: "DELETE" })
      // 404: outro aparelho já apagou. O resultado é o mesmo.
      if (!res.ok && res.status !== 404) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error ?? "Não deu para apagar. Tente de novo.")
      }
      showNotice(`Pedido #${number} apagado`, null)
      await refresh().catch(() => {})
      // Da tela do pedido volta para a fila (onde o aviso aparece); no histórico, a lista recarrega.
      if (variant === "full") router.replace("/admin")
      else router.refresh()
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não deu para apagar. Tente de novo."
      if (variant === "row") showNotice(message, null)
      else setError(message)
      setBusy(false)
    }
  }

  if (variant === "row") {
    return (
      <button
        type="button"
        onClick={run}
        disabled={busy}
        aria-label={`Apagar o pedido #${number}`}
        className="flex min-h-[64px] w-[60px] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-red-900/70 text-red-300 active:bg-red-950 disabled:opacity-50"
      >
        <Trash2 size={20} aria-hidden="true" />
        <span className="text-[12px] font-bold">{busy ? "…" : "Apagar"}</span>
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="rounded-lg bg-red-950 px-3 py-2 text-[16px] font-bold text-red-200">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border-2 border-red-800 text-[17px] font-bold text-red-300 active:bg-red-950 disabled:opacity-50"
      >
        <Trash2 size={20} aria-hidden="true" />
        {busy ? "Apagando…" : "Apagar pedido"}
      </button>
      <p className="text-center text-[14px] text-stone-400">Some de vez, inclusive do histórico.</p>
    </div>
  )
}
