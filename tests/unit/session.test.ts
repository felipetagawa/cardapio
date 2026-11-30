import { expect, test } from "vitest"
import { createSessionToken, verifySessionToken } from "@/lib/auth/session"
const secret = "s".repeat(32), t0 = Date.UTC(2026, 9, 27)
test("token válido", async () => expect(await verifySessionToken(await createSessionToken(secret, t0), secret, t0 + 1000)).toBe(true))
test("expira em 60 dias", async () => expect(await verifySessionToken(await createSessionToken(secret, t0), secret, t0 + 61 * 864e5)).toBe(false))
test("adulterado", async () => expect(await verifySessionToken((await createSessionToken(secret, t0)).replace(/^\d/, "9"), secret, t0)).toBe(false))
test("outro segredo", async () => expect(await verifySessionToken(await createSessionToken(secret, t0), "x".repeat(32), t0)).toBe(false))
test("sem token", async () => expect(await verifySessionToken(undefined, secret, t0)).toBe(false))
