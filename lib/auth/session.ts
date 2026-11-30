// Cookie do aparelho liberado: "<deviceId>.<expiraMs>.<assinatura HMAC>". Roda no middleware
// (Edge) e nas rotas, por isso só usa WebCrypto.

export const SESSION_COOKIE = "jp_session"
export const SESSION_DAYS = 365

const DAY_MS = 864e5
const DEVICE_ID = /^[A-Za-z0-9_-]+$/
const encoder = new TextEncoder()

function toBase64Url(bytes: ArrayBuffer): string {
  let binary = ""
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  return toBase64Url(await crypto.subtle.sign("HMAC", key, encoder.encode(message)))
}

/** Compares two strings without stopping at the first difference. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function createSessionToken(deviceId: string, secret: string, nowMs: number): Promise<string> {
  if (!DEVICE_ID.test(deviceId)) throw new Error("deviceId inválido")
  const payload = `${deviceId}.${nowMs + SESSION_DAYS * DAY_MS}`
  return `${payload}.${await hmac(secret, payload)}`
}

export type SessionClaims = { deviceId: string; expiresMs: number }

/** Confere assinatura e prazo. Não sabe se o aparelho ainda está liberado: isso é no banco. */
export async function parseSessionToken(token: string | undefined, secret: string, nowMs: number): Promise<SessionClaims | null> {
  if (!token || !secret) return null
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const [deviceId, expires, signature] = parts
  if (!DEVICE_ID.test(deviceId) || !/^\d+$/.test(expires) || !signature) return null
  if (!sameText(signature, await hmac(secret, `${deviceId}.${expires}`))) return null
  const expiresMs = Number(expires)
  return expiresMs > nowMs ? { deviceId, expiresMs } : null
}

/** Compares two strings in constant time by comparing their HMACs. */
export async function passwordMatches(given: string, expected: string, secret: string): Promise<boolean> {
  if (!expected) return false
  return sameText(await hmac(secret, given), await hmac(secret, expected))
}

/** Hash guardado no banco no lugar do código de liberação. */
export function hashDeviceCode(code: string, secret: string): Promise<string> {
  return hmac(secret, `device-code:${code}`)
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DAYS * 86400,
    secure: process.env.NODE_ENV === "production",
  }
}
