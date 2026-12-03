// 30 pedidos de voz a cada 10 min por aparelho. Fica na memória da função: na Vercel cada
// instância conta separado, então é um freio contra toque repetido, não uma garantia.
export const VOICE_LIMIT = 30
export const VOICE_WINDOW_MS = 10 * 60_000

const hits = new Map<string, number[]>()

export function takeVoiceSlot(deviceId: string, now = Date.now()): boolean {
  const recent = (hits.get(deviceId) ?? []).filter((t) => now - t < VOICE_WINDOW_MS)
  if (recent.length >= VOICE_LIMIT) {
    hits.set(deviceId, recent)
    return false
  }
  recent.push(now)
  hits.set(deviceId, recent)
  return true
}

/** Só para testes. */
export function resetVoiceSlots(): void {
  hits.clear()
}
