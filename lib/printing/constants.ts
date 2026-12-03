export const STATION_LEASE_MS = 90_000
export const CONFIRM_TIMEOUT_MS = 30_000
export const MAX_ATTEMPTS = 3
export const RETRY_DELAYS_MS = [10_000, 30_000]
export const PAIR_CODE_TTL_MS = 600_000
export const PAIR_MAX_FAILURES = 5
// Loja aberta: 1,5 s entre consultas, para o cupom sair logo depois de o pedido entrar.
// O firmware aceita até 1 s (net.cpp limita pollMs a ≥ 1000).
export const STATION_POLL_OPEN_MS = 1_500
export const STATION_POLL_CLOSED_MS = Number(process.env.STATION_POLL_CLOSED_MS) || 60_000
// Loja fechada fora da janela de atendimento (lib/domain/storeHours): consulta bem menos, para o
// banco poder dormir. Nunca passa do começo da próxima janela (ver lib/printing/schedule).
export const STATION_POLL_SLEEP_MS = 30 * 60_000
// Folga dos limites de "sem internet" do painel, além do intervalo que a estação recebeu.
export const STATION_OFFLINE_SLACK_MS = 30_000
export const STATION_OFFLINE_CLOSED_MIN_MS = 300_000
export const HEARTBEAT_WRITE_MS = 15_000
export const CHUNK_SIZE = 100
export const CHUNK_DELAY_MS = 60
export const PRINTER_NAME = "MPT-II"
export const FIRMWARE_MAX_LEN = 40
