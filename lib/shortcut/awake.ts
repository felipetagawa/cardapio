// A Vercel desliga uma rota parada, e a primeira chamada depois disso leva de 1,5 a 2 s para acordar.
// O print do atalho chega de tempos em tempos e pagava essa espera quase sempre. Quem já consulta o
// servidor sem parar (o painel aberto e a placa da impressora) dá um toque nela de vez em quando.
// Com os dois desligados ninguém toca, e o servidor e o banco dormem como antes.

/** Bem menos que o tempo que a rota leva para dormir: com 15 minutos parada ela já tinha dormido. */
export const AWAKE_EVERY_MS = 3 * 60_000
const TIMEOUT_MS = 10_000

let lastTouch = 0

/** Chamado a cada consulta. Nunca falha: sem o toque, o print só demora mais. */
export async function keepShortcutAwake(origin: string, now = Date.now()): Promise<void> {
  if (process.env.NODE_ENV !== "production" || now - lastTouch < AWAKE_EVERY_MS) return
  lastTouch = now
  await fetch(`${origin}/api/atalho/print`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }).catch((e: unknown) => {
    console.warn("shortcut-awake", { error: e instanceof Error ? e.name : "desconhecido" })
  })
}
