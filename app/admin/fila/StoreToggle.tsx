"use client"

import { useEffect, useState } from "react"
import { useQueue } from "../QueueProvider"

export function StoreToggle() {
  const { isOpen, loaded, refresh } = useQueue()
  const [pending, setPending] = useState<boolean | null>(null)
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)
  const shown = pending ?? isOpen

  // Mantém o valor novo na tela até a fila confirmar, para não "voltar" por um instante.
  useEffect(() => {
    if (pending === null || saving) return
    if (pending === isOpen) return setPending(null)
    const timer = setTimeout(() => setPending(null), 8000)
    return () => clearTimeout(timer)
  }, [pending, saving, isOpen])

  const toggle = async () => {
    const next = !shown
    if (!next && !window.confirm("Fechar a loja? O link para de aceitar pedidos.")) return
    setPending(next)
    setSaving(true)
    setError(false)
    try {
      const res = await fetch("/api/admin/store", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isOpen: next }),
      })
      if (!res.ok) throw new Error()
      await refresh()
    } catch {
      setPending(null)
      setError(true)
      setTimeout(() => setError(false), 4000)
    } finally {
      setSaving(false)
    }
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={shown}
      onClick={toggle}
      disabled={!loaded || saving}
      className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3.5 text-[15px] font-bold disabled:opacity-70 ${
        shown ? "border-green-700 bg-green-950 text-green-200" : "border-red-800 bg-red-950 text-red-200"
      }`}
    >
      <span
        aria-hidden="true"
        className={`relative h-6 w-10 rounded-full transition-colors ${shown ? "bg-green-500" : "bg-stone-600"}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${shown ? "left-[18px]" : "left-0.5"}`}
        />
      </span>
      {error ? "Não mudou" : !loaded ? "Loja…" : shown ? "Loja aberta" : "Loja fechada"}
    </button>
  )
}
