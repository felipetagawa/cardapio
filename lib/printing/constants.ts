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
// Pedaços enviados à impressora (Bluetooth do MPT-II): 100 bytes a cada 60 ms foi o que funcionou.
// Dá para ajustar na Vercel sem mexer no código, depois de testar com "Imprimir teste".
export const CHUNK_SIZE = Number(process.env.STATION_CHUNK_SIZE) || 100
export const CHUNK_DELAY_MS = Number(process.env.STATION_CHUNK_DELAY_MS) || 60
// Cupom: faixas branco no preto (GS B). Se o teste mostrar que esta impressora não entende,
// troque para false: o destaque vira negrito e letra grande.
export const RECEIPT_INVERT = true
// Logo no topo do cupom (cerca de 4,5 KB, uns 2,7 s a mais de envio com os pedaços de 100 bytes).
export const RECEIPT_LOGO = true
export const PRINTER_NAME = "MPT-II"
export const FIRMWARE_MAX_LEN = 40
