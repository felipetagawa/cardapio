export const SESSION_COOKIE = "jp_session"
export const SESSION_DAYS = 60

const DAY_MS = 864e5
const encoder = new TextEncoder()

function toBase64Url(bytes: ArrayBuffer): string {
  let binary = ""
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  return toBase64Url(await crypto.subtle.sign("HMAC", key, encoder.encode(message)))
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function createSessionToken(secret: string, nowMs: number): Promise<string> {
  const expires = String(nowMs + SESSION_DAYS * DAY_MS)
  return `${expires}.${await hmac(secret, expires)}`
}

export async function verifySessionToken(token: string | undefined, secret: string, nowMs: number): Promise<boolean> {
  if (!token || !secret) return false
  const [expires, signature, ...rest] = token.split(".")
  if (!expires || !signature || rest.length > 0 || !/^\d+$/.test(expires)) return false
  if (!sameText(signature, await hmac(secret, expires))) return false
  return Number(expires) > nowMs
}

/** Compares two strings in constant time by comparing their HMACs. */
export async function passwordMatches(given: string, expected: string, secret: string): Promise<boolean> {
  if (!expected) return false
  return sameText(await hmac(secret, given), await hmac(secret, expected))
}
