import { expect, test } from "vitest"
import { createSessionToken, parseSessionToken, SESSION_DAYS } from "@/lib/auth/session"

const secret = "s".repeat(32), t0 = Date.UTC(2026, 10, 30), DAY = 864e5
const device = "ckdevice123"

test("formato: aparelho.prazo.assinatura", async () => {
  const token = await createSessionToken(device, secret, t0)
  const [id, expires, sig, ...rest] = token.split(".")
  expect([id, Number(expires), rest.length]).toEqual([device, t0 + SESSION_DAYS * DAY, 0])
  expect(sig).toMatch(/^[A-Za-z0-9_-]{20,}$/)
})
test("token válido devolve o aparelho e o prazo", async () => {
  const token = await createSessionToken(device, secret, t0)
  expect(await parseSessionToken(token, secret, t0 + 1000)).toEqual({ deviceId: device, expiresMs: t0 + 365 * DAY })
})
test("vale 1 ano", async () => {
  const token = await createSessionToken(device, secret, t0)
  expect(await parseSessionToken(token, secret, t0 + 364 * DAY)).not.toBeNull()
  expect(await parseSessionToken(token, secret, t0 + 366 * DAY)).toBeNull()
})
test("trocar o aparelho invalida a assinatura", async () => {
  const token = await createSessionToken(device, secret, t0)
  expect(await parseSessionToken(token.replace(device, "outroaparelho"), secret, t0)).toBeNull()
})
test("trocar o prazo invalida a assinatura", async () => {
  const [id, expires, sig] = (await createSessionToken(device, secret, t0)).split(".")
  expect(await parseSessionToken(`${id}.${Number(expires) + 1}.${sig}`, secret, t0)).toBeNull()
})
test("outro segredo", async () => {
  expect(await parseSessionToken(await createSessionToken(device, secret, t0), "x".repeat(32), t0)).toBeNull()
})
test("cookie do formato antigo (prazo.assinatura) não vale mais", async () => {
  const [, expires, sig] = (await createSessionToken(device, secret, t0)).split(".")
  expect(await parseSessionToken(`${expires}.${sig}`, secret, t0)).toBeNull()
})
test.each([undefined, "", "a.b", "a.b.c.d", "a b.1.x", ".1.x"])("token %j é recusado", async (token) => {
  expect(await parseSessionToken(token, secret, t0)).toBeNull()
})
test("sem segredo nada vale", async () => {
  expect(await parseSessionToken(await createSessionToken(device, secret, t0), "", t0)).toBeNull()
})
