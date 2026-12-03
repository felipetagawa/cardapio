import { inStationWindow, msUntilStationWindow } from "@/lib/domain/storeHours"
import {
  STATION_OFFLINE_CLOSED_MIN_MS,
  STATION_OFFLINE_SLACK_MS,
  STATION_POLL_CLOSED_MS,
  STATION_POLL_OPEN_MS,
  STATION_POLL_SLEEP_MS,
} from "./constants"

// De quanto em quanto tempo a estação consulta o servidor, e quanto tempo o painel espera antes
// de dizer que ela está sem internet. Funções puras: o horário entra por parâmetro.

/**
 * Intervalo com a loja fechada e sem cupom na fila: 60 s dentro da janela de atendimento; fora
 * dela 30 min, mas nunca além do começo da próxima janela (às 17:00 a estação já está nos 60 s).
 */
export function idlePollMs(at: Date): number {
  if (inStationWindow(at)) return STATION_POLL_CLOSED_MS
  return Math.min(STATION_POLL_SLEEP_MS, Math.max(1_000, msUntilStationWindow(at)))
}

/** Loja aberta ou cupom esperando/imprimindo: STATION_POLL_OPEN_MS (1,5 s). Senão, o intervalo de loja fechada. */
export function stationPollMs(at: Date, busy: boolean): number {
  return busy ? STATION_POLL_OPEN_MS : idlePollMs(at)
}

/**
 * Tempo sem notícia até o painel mostrar "sem internet". Conta com o intervalo que a estação
 * recebeu na última consulta (`lastSeen`) como se a loja estivesse fechada nela: logo depois de
 * abrir, a estação ainda pode estar esperando esse intervalo inteiro, até 30 min fora da janela.
 * Com a loja fechada, tolera perder uma consulta.
 */
export function stationOfflineLimitMs(lastSeen: Date, storeOpen: boolean): number {
  const idle = idlePollMs(lastSeen)
  if (storeOpen) return idle + STATION_OFFLINE_SLACK_MS
  return Math.max(STATION_OFFLINE_CLOSED_MIN_MS, 2 * idle + STATION_OFFLINE_SLACK_MS)
}
