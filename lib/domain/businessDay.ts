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
