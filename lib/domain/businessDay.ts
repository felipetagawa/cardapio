const TIME_ZONE = "America/Sao_Paulo"
const DAY_STARTS_AT_HOURS = 6

const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

// O dia de trabalho vira às 6h (São Paulo): de 00:00 a 05:59 ainda é o dia anterior.
export function businessDay(at: Date): string {
  return formatter.format(new Date(at.getTime() - DAY_STARTS_AT_HOURS * 60 * 60 * 1000))
}

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

// Intervalo [from, to) que cobre os dias de trabalho de `first` a `last` (AAAA-MM-DD):
// das 6h do primeiro até as 6h do dia seguinte ao último. O Brasil não tem horário de verão
// desde 2019, então o fuso de São Paulo é sempre -03:00. Data inválida ou invertida: null.
export function businessDayRange(first: string, last: string = first): { from: Date; to: Date } | null {
  const a = DAY_PATTERN.exec(first)
  const b = DAY_PATTERN.exec(last)
  if (!a || !b || last < first) return null
  const next = new Date(Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]) + 1)).toISOString().slice(0, 10)
  const from = new Date(`${first}T0${DAY_STARTS_AT_HOURS}:00:00-03:00`)
  const to = new Date(`${next}T0${DAY_STARTS_AT_HOURS}:00:00-03:00`)
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null
  return { from, to }
}

const DAY_MS = 24 * 60 * 60 * 1000
const utcDay = (day: string) => Date.parse(`${day}T00:00:00Z`)

// Período de dias de trabalho (AAAA-MM-DD, já válidos) com no máximo `maxDays` dias: se passar,
// fica com os últimos `maxDays`, terminando em `last`.
export function capDayRange(first: string, last: string, maxDays: number): { first: string; last: string; cut: boolean } {
  const days = Math.round((utcDay(last) - utcDay(first)) / DAY_MS) + 1
  if (days <= maxDays) return { first, last, cut: false }
  const start = new Date(utcDay(last) - (maxDays - 1) * DAY_MS).toISOString().slice(0, 10)
  return { first: start, last, cut: true }
}

/** O fim de semana da loja (quinta a domingo): o que está correndo ou, de segunda a quarta, o que passou. */
export function weekendRange(today: string): { first: string; last: string } {
  const THURSDAY = 4
  const since = (new Date(utcDay(today)).getUTCDay() - THURSDAY + 7) % 7
  const day = (offset: number) => new Date(utcDay(today) + offset * DAY_MS).toISOString().slice(0, 10)
  return { first: day(-since), last: day(3 - since) }
}
