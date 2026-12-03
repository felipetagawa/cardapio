import { TIME_ZONE } from "@/lib/config"

// Horário de atendimento da loja, num lugar só. O site mostra o mesmo texto (STORE_HOURS_LABEL);
// a estação de impressão usa os dias e horários para saber quando pode consultar menos.

/** Dias da semana como em Date.getDay(): 0 = domingo … 6 = sábado. */
export const STORE_HOURS = {
  days: [4, 5, 6, 0] as readonly number[], // quinta, sexta, sábado e domingo
  opensAt: "18:00",
  closesAt: "23:00",
}

export const STORE_HOURS_LABEL = `Quinta a domingo · ${STORE_HOURS.opensAt} às ${STORE_HOURS.closesAt}`

const MINUTE_MS = 60_000
const DAY_MIN = 24 * 60

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number)
  return h * 60 + m
}

/**
 * Janela em que a estação fica atenta mesmo com a loja fechada: nos dias de atendimento, de uma
 * hora antes de abrir até a meia-noite. [startMin, endMin) em minutos do dia; não passa da
 * meia-noite.
 */
export const STATION_WINDOW = {
  days: STORE_HOURS.days,
  startMin: toMinutes(STORE_HOURS.opensAt) - 60,
  endMin: DAY_MIN,
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

const formatter = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

/** Dia da semana e minutos desde a meia-noite, no horário de São Paulo. */
function localTime(at: Date): { weekday: number; minutes: number } {
  const parts = Object.fromEntries(formatter.formatToParts(at).map((p) => [p.type, p.value]))
  return { weekday: WEEKDAYS[parts.weekday], minutes: Number(parts.hour) * 60 + Number(parts.minute) }
}

export function inStationWindow(at: Date): boolean {
  const { weekday, minutes } = localTime(at)
  return STATION_WINDOW.days.includes(weekday) && minutes >= STATION_WINDOW.startMin && minutes < STATION_WINDOW.endMin
}

/** Quanto falta (ms) para a próxima janela começar. Dentro da janela: 0. */
export function msUntilStationWindow(at: Date): number {
  if (inStationWindow(at)) return 0
  const { weekday, minutes } = localTime(at)
  // Os segundos do minuto atual já passaram: desconta para cair no começo exato da janela.
  const intoMinute = at.getTime() % MINUTE_MS
  for (let d = 0; d <= 7; d++) {
    if (!STATION_WINDOW.days.includes((weekday + d) % 7)) continue
    const ahead = d * DAY_MIN + STATION_WINDOW.startMin - minutes
    if (ahead > 0) return ahead * MINUTE_MS - intoMinute
  }
  return 7 * DAY_MIN * MINUTE_MS // sem dias de atendimento: não acontece
}

const DAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"]
const hourLabel = (hhmm: string) => {
  const [h, m] = hhmm.split(":")
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`
}

/**
 * Texto da faixa "Fechado agora": quando a loja volta a abrir ("Abrimos quinta às 18h").
 * Dentro do horário de atendimento devolve null: fechada nessa hora é pausa da loja, sem hora certa.
 */
export function nextOpeningLabel(at: Date): string | null {
  const { weekday, minutes } = localTime(at)
  const opens = toMinutes(STORE_HOURS.opensAt)
  const closes = toMinutes(STORE_HOURS.closesAt)
  const time = hourLabel(STORE_HOURS.opensAt)
  if (STORE_HOURS.days.includes(weekday)) {
    if (minutes < opens) return `Abrimos hoje às ${time}`
    if (minutes < closes) return null
  }
  for (let d = 1; d <= 7; d++) {
    const day = (weekday + d) % 7
    if (STORE_HOURS.days.includes(day)) return d === 1 ? `Abrimos amanhã às ${time}` : `Abrimos ${DAY_NAMES[day]} às ${time}`
  }
  return null
}
