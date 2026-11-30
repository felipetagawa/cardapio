export const STATION_LEASE_MS = 90_000
export const CONFIRM_TIMEOUT_MS = 30_000
export const MAX_ATTEMPTS = 3
export const RETRY_DELAYS_MS = [10_000, 30_000]
export const PAIR_CODE_TTL_MS = 600_000
export const PAIR_MAX_FAILURES = 5
export const STATION_POLL_OPEN_MS = 3_000
export const STATION_POLL_CLOSED_MS = Number(process.env.STATION_POLL_CLOSED_MS) || 60_000
// Logo depois de abrir a loja, a estação ainda pode estar no intervalo de loja fechada: os limites
// de "sem internet" contam com uma consulta inteira desse intervalo, mais uma folga.
export const STATION_OFFLINE_OPEN_MS = STATION_POLL_CLOSED_MS + 30_000
export const STATION_OFFLINE_CLOSED_MS = Math.max(300_000, 2 * STATION_POLL_CLOSED_MS + 30_000)
export const HEARTBEAT_WRITE_MS = 15_000
export const CHUNK_SIZE = 100
export const CHUNK_DELAY_MS = 60
export const PRINTER_NAME = "MPT-II"
export const FIRMWARE_MAX_LEN = 40
