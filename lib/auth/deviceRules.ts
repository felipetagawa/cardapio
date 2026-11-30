// Regras dos aparelhos autorizados, sem banco: testadas em tests/unit/deviceRules.test.ts.

const MIN_MS = 60_000
const DAY_MS = 864e5

export const CODE_TTL_MS = 10 * MIN_MS
export const MAX_CODE_ATTEMPTS = 5
export const MAX_PASSWORD_FAILURES = 5
export const PASSWORD_LOCK_MS = 15 * MIN_MS
export const LAST_SEEN_EVERY_MS = 5 * MIN_MS
/** Faltando menos que isso para o cookie vencer, ele volta a valer 1 ano. */
export const RENEW_WHEN_LEFT_MS = 182 * DAY_MS
export const DEVICE_NAME_MAX = 40

/** `randomBelow(n)` devolve um inteiro de 0 a n-1 (crypto.randomInt no servidor). */
export function generateCode(randomBelow: (max: number) => number): string {
  return String(randomBelow(1_000_000)).padStart(6, "0")
}

export function codeExpiresAt(now: Date): Date {
  return new Date(now.getTime() + CODE_TTL_MS)
}

/** Aceita espaços e traços no meio ("123 456"); qualquer outra coisa não é código. */
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string") return null
  const digits = input.replace(/[\s-]/g, "")
  return /^\d{6}$/.test(digits) ? digits : null
}

export function formatCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`
}

export type CodeState = { usedAt: Date | null; expiresAt: Date; failedAttempts: number }

export function codeUsable(code: CodeState, now: Date): boolean {
  return code.usedAt === null && code.expiresAt.getTime() > now.getTime() && code.failedAttempts < MAX_CODE_ATTEMPTS
}

/** A senha só libera aparelho quando não há nenhum liberado, ou com a chave de recuperação ligada. */
export function passwordLoginOpen(activeDevices: number, allowPasswordLogin: string | undefined): boolean {
  return activeDevices === 0 || allowPasswordLogin === "1"
}

/** `failures` já conta o erro de agora. */
export function afterWrongPassword(failures: number, now: Date): { loginFailures: number; loginLockedUntil: Date | null } {
  if (failures >= MAX_PASSWORD_FAILURES) return { loginFailures: 0, loginLockedUntil: new Date(now.getTime() + PASSWORD_LOCK_MS) }
  return { loginFailures: failures, loginLockedUntil: null }
}

export function passwordLockMinutesLeft(lockedUntil: Date | null, now: Date): number {
  if (!lockedUntil) return 0
  const left = lockedUntil.getTime() - now.getTime()
  return left > 0 ? Math.ceil(left / MIN_MS) : 0
}

export function normalizeDeviceName(input: unknown): string | null {
  if (typeof input !== "string") return null
  const name = input.trim().replace(/\s+/g, " ").slice(0, DEVICE_NAME_MAX).trim()
  return name || null
}

export function shouldTouchLastSeen(lastSeenAt: Date, now: Date): boolean {
  return now.getTime() - lastSeenAt.getTime() >= LAST_SEEN_EVERY_MS
}

export function shouldRenewSession(expiresMs: number, nowMs: number): boolean {
  return expiresMs - nowMs < RENEW_WHEN_LEFT_MS
}

const dayKey = (d: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d)

/** "agora há pouco", "há 25 min", "hoje, 21:30", "ontem, 21:30" ou "28/11/2026". */
export function lastSeenLabel(lastSeen: Date, now: Date, timeZone: string): string {
  const minutes = Math.floor((now.getTime() - lastSeen.getTime()) / MIN_MS)
  if (minutes < 10) return "agora há pouco"
  if (minutes < 60) return `há ${minutes} min`
  const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone }).format(lastSeen)
  if (dayKey(lastSeen, timeZone) === dayKey(now, timeZone)) return `hoje, ${time}`
  if (dayKey(lastSeen, timeZone) === dayKey(new Date(now.getTime() - DAY_MS), timeZone)) return `ontem, ${time}`
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(lastSeen)
}
