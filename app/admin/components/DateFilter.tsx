"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

// Escolhe o período do histórico em dias de trabalho (AAAA-MM-DD). "Hoje" é o padrão da página, e
// "Fim de semana" vai de quinta a domingo; outras datas ficam atrás de um toque. `keep` é o filtro de
// pagamento da URL, que continua ao trocar o período.
export default function DateFilter({ from, to, today, weekend, keep }: { from: string; to: string; today: string; weekend: { first: string; last: string }; keep: string }) {
  const router = useRouter()
  const [start, setStart] = useState(from)
  const [end, setEnd] = useState(to)
  const isToday = from === today && to === today
  const isWeekend = from === weekend.first && to === weekend.last

  const apply = () => {
    if (!start || !end || end < start) return
    router.push(`/admin/historico?from=${start}&to=${end}${keep}`)
  }
  const field =
    "min-h-[48px] w-full min-w-0 rounded-xl border border-stone-700 bg-stone-900 px-3 text-[17px] text-stone-50 [color-scheme:dark]"

  const quick = (on: boolean) =>
    `min-h-[56px] rounded-xl text-[17px] font-bold ${on ? "bg-orange-500 text-stone-900" : "border border-stone-700 text-stone-100"}`

  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => router.push(`/admin/historico?from=${today}&to=${today}${keep}`)} aria-pressed={isToday} className={quick(isToday)}>
          Hoje
        </button>
        <button
          type="button"
          onClick={() => router.push(`/admin/historico?from=${weekend.first}&to=${weekend.last}${keep}`)}
          aria-pressed={isWeekend}
          className={quick(isWeekend)}
        >
          Fim de semana
        </button>
      </div>
      <details open={!isToday && !isWeekend}>
        <summary className="flex min-h-[48px] cursor-pointer items-center text-[16px] font-bold text-orange-300">Escolher outras datas</summary>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex min-w-0 flex-col gap-1 text-[13px] font-bold uppercase tracking-wider text-stone-400">
            De
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={field} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[13px] font-bold uppercase tracking-wider text-stone-400">
            Até
            <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} className={field} />
          </label>
          <button
            type="button"
            onClick={apply}
            disabled={!start || !end || end < start}
            className="col-span-2 min-h-[56px] rounded-xl border border-stone-700 text-[17px] font-extrabold text-stone-100 disabled:opacity-60"
          >
            Aplicar
          </button>
        </div>
      </details>
    </div>
  )
}
