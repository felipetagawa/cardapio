import Link from "next/link"
import { Suspense } from "react"
import { ChevronRight } from "lucide-react"
import { TIME_ZONE } from "@/lib/config"
import { businessDay, businessDayRange, capDayRange, weekendRange } from "@/lib/domain/businessDay"
import { formatBRL } from "@/lib/domain/format"
import type { Stage } from "@/lib/domain/stage"
import { listHistory } from "@/lib/orders/queue"
import DateFilter from "../components/DateFilter"
import { DeleteOrderButton } from "../components/DeleteOrderButton"
import { NoticeToast } from "../components/NoticeToast"
import { requireSessionPage } from "@/lib/auth/requireSession"

export const dynamic = "force-dynamic"

// Mais que isso carregaria milhares de pedidos de uma vez no celular.
const MAX_DAYS = 62

const STAGE_LABELS: Record<Stage, string> = {
  DRAFT: "Rascunho",
  QUEUED: "Na fila",
  READY: "Pronto",
  OUT: "Na rua",
  DELIVERED: "Entregue",
  PICKED_UP: "Retirado",
  CANCELED: "Cancelado",
}

const STAGE_STYLES: Record<Stage, string> = {
  DRAFT: "border border-stone-600 text-stone-300",
  QUEUED: "bg-orange-500 text-stone-900",
  READY: "bg-sky-900 text-sky-100",
  OUT: "bg-sky-900 text-sky-100",
  DELIVERED: "bg-emerald-900 text-emerald-100",
  PICKED_UP: "bg-emerald-900 text-emerald-100",
  CANCELED: "bg-stone-800 text-stone-400",
}

const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE })
const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TIME_ZONE })
const dayFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" })

function dayLabel(day: string) {
  return dayFmt.format(new Date(`${day}T12:00:00Z`))
}

const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" })

type Search = { from?: string; to?: string }

export default async function HistoryPage({ searchParams }: { searchParams: Search }) {
  await requireSessionPage("/admin/historico")
  const today = businessDay(new Date())
  const asked = businessDayRange(searchParams.from ?? "", searchParams.to ?? searchParams.from ?? "")
  const capped = asked
    ? capDayRange(searchParams.from!, searchParams.to ?? searchParams.from!, MAX_DAYS)
    : { first: today, last: today, cut: false }
  const from = capped.first
  const to = capped.last
  const range = businessDayRange(from, to)!
  const { orders, days, total, count } = await listHistory(range)
  const multiDay = from !== to

  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-3.5 border-b border-stone-800 px-4 pb-4 pt-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] font-medium text-stone-400">
            {multiDay ? `${dayLabel(from)} a ${dayLabel(to)}` : dayLabel(from)}
          </span>
          <h1 className="text-[30px] font-extrabold leading-tight tracking-tight">Histórico</h1>
        </div>
        {capped.cut && (
          <p role="status" className="rounded-xl border border-orange-800 bg-orange-950 px-3.5 py-2.5 text-[15px] font-bold text-orange-200">
            Período grande demais: mostrando só os últimos {MAX_DAYS} dias, de {dayLabel(from)} a {dayLabel(to)}.
          </p>
        )}
        <Suspense fallback={null}>
          {/* key: voltar ou avançar no navegador troca o período, e os campos acompanham. */}
          <DateFilter key={`${from}-${to}`} from={from} to={to} today={today} weekend={weekendRange(today)} />
        </Suspense>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1 rounded-2xl border border-stone-800 bg-stone-900 p-3.5">
            <span className="text-[13px] font-bold uppercase tracking-wider text-stone-400">Total do período</span>
            <span className="text-[26px] font-extrabold leading-none tabular-nums text-orange-400">{formatBRL(total)}</span>
          </div>
          <div className="flex flex-col gap-1 rounded-2xl border border-stone-800 bg-stone-900 p-3.5">
            <span className="text-[13px] font-bold uppercase tracking-wider text-stone-400">Pedidos</span>
            <span className="text-[26px] font-extrabold leading-none tabular-nums">{count}</span>
          </div>
        </div>
        {multiDay && days.length > 0 && (
          <ul className="flex flex-col divide-y divide-stone-800 rounded-2xl border border-stone-800 bg-stone-900">
            {days.map((d) => (
              <li key={d.day}>
                <Link href={`/admin/historico?from=${d.day}&to=${d.day}`} className="flex min-h-[52px] items-center gap-3 px-3.5 text-[17px]">
                  <span className="font-bold">{weekdayFmt.format(new Date(`${d.day}T12:00:00Z`))}</span>
                  <span className="text-[15px] text-stone-400">{d.count === 1 ? "1 pedido" : `${d.count} pedidos`}</span>
                  <span className="ml-auto font-extrabold tabular-nums">{formatBRL(d.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[13px] text-stone-400">Soma os pedidos que entraram no app, menos cancelados e rascunhos.</p>
      </header>

      <main className="flex flex-col gap-2 px-4 pb-6 pt-4">
        {orders.length === 0 ? (
          <p className="py-10 text-center text-[17px] text-stone-400">Nenhum pedido neste período.</p>
        ) : (
          orders.map((o) => {
            const at = new Date(o.createdAt)
            return (
              <div key={o.id} className="flex items-stretch gap-2">
              <Link
                href={`/admin/pedido/${o.id}`}
                className={`flex min-h-[64px] min-w-0 flex-1 items-center gap-3 rounded-2xl border border-stone-800 bg-stone-900 px-3.5 py-3 ${
                  o.stage === "CANCELED" ? "opacity-70" : ""
                }`}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-baseline gap-2">
                    <span className="text-[22px] font-extrabold leading-none text-stone-50">#{o.number}</span>
                    <span className="text-[14px] font-medium tabular-nums text-stone-400">
                      {multiDay ? `${dateFmt.format(at)} · ` : ""}
                      {timeFmt.format(at)}
                    </span>
                  </div>
                  <span className="truncate text-[16px] text-stone-300">{o.customerName ?? "Sem nome"}</span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className="text-[17px] font-extrabold tabular-nums">{formatBRL(o.total)}</span>
                  <span className={`rounded-md px-2 py-1 text-[12px] font-extrabold tracking-wide ${STAGE_STYLES[o.stage]}`}>
                    {STAGE_LABELS[o.stage]}
                  </span>
                </div>
                <ChevronRight size={20} className="shrink-0 text-stone-500" aria-hidden="true" />
              </Link>
              <DeleteOrderButton id={o.id} number={o.number} variant="row" />
              </div>
            )
          })
        )}
      </main>
      <NoticeToast />
    </div>
  )
}
