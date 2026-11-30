"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

// Escolhe o período do histórico em dias de trabalho (AAAA-MM-DD). "Hoje" volta ao padrão da página.
export default function DateFilter({ from, to, today }: { from: string; to: string; today: string }) {
  const router = useRouter()
  const [start, setStart] = useState(from)
  const [end, setEnd] = useState(to)
  const isToday = from === today && to === today

  const apply = () => {
    if (!start || !end || end < start) return
    router.push(`/admin/historico?from=${start}&to=${end}`)
  }
  const goToday = () => {
    setStart(today)
    setEnd(today)
    router.push("/admin/historico")
  }

  const field =
    "min-h-[48px] w-full min-w-0 rounded-xl border border-stone-700 bg-stone-900 px-3 text-[17px] text-stone-50 [color-scheme:dark]"

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-[13px] font-bold uppercase tracking-wider text-stone-400">
          De
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={field} />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-[13px] font-bold uppercase tracking-wider text-stone-400">
          Até
          <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} className={field} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={goToday}
          aria-pressed={isToday}
          className={`min-h-[56px] rounded-xl text-[17px] font-bold ${
            isToday ? "bg-stone-800 text-stone-300" : "border border-stone-700 text-stone-100"
          }`}
        >
          Hoje
        </button>
        <button
          type="button"
          onClick={apply}
          disabled={!start || !end || end < start}
          className="min-h-[56px] rounded-xl bg-orange-500 text-[17px] font-extrabold text-stone-900 disabled:opacity-60"
        >
          Aplicar
        </button>
      </div>
    </div>
  )
}
