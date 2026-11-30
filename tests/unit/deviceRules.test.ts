import { describe, expect, test } from "vitest"
import {
  CODE_TTL_MS,
  MAX_CODE_ATTEMPTS,
  PASSWORD_LOCK_MS,
  afterWrongPassword,
  codeExpiresAt,
  codeUsable,
  formatCode,
  lastSeenLabel,
  generateCode,
  normalizeCode,
  normalizeDeviceName,
  passwordLockMinutesLeft,
  passwordLoginOpen,
  shouldRenewSession,
  shouldTouchLastSeen,
} from "@/lib/auth/deviceRules"

const now = new Date(Date.UTC(2026, 10, 30, 22, 0))
const MIN = 60_000, DAY = 864e5

describe("código de liberação", () => {
  test("6 números, sempre com zeros à esquerda", () => {
    expect(generateCode(() => 42)).toBe("000042")
    expect(generateCode(() => 999_999)).toBe("999999")
  })
  test("vale 10 minutos", () => {
    expect(CODE_TTL_MS).toBe(10 * MIN)
    expect(codeExpiresAt(now).getTime()).toBe(now.getTime() + 10 * MIN)
  })
  test.each([
    ["123456", "123456"],
    [" 123 456 ", "123456"],
    ["123-456", "123456"],
    ["12345", null],
    ["1234567", null],
    ["abcdef", null],
    [123456, null],
    [undefined, null],
  ])("normalizeCode(%j) → %j", (input, out) => expect(normalizeCode(input)).toBe(out))
  test("aparece em dois grupos para ler em voz alta", () => expect(formatCode("004213")).toBe("004 213"))

  const fresh = { usedAt: null, expiresAt: new Date(now.getTime() + 5 * MIN), failedAttempts: 0 }
  test("código novo serve", () => expect(codeUsable(fresh, now)).toBe(true))
  test("serve uma vez só", () => expect(codeUsable({ ...fresh, usedAt: now }, now)).toBe(false))
  test("vencido não serve", () => expect(codeUsable({ ...fresh, expiresAt: now }, now)).toBe(false))
  test("4 erros ainda deixam usar; 5 erros invalidam", () => {
    expect(MAX_CODE_ATTEMPTS).toBe(5)
    expect(codeUsable({ ...fresh, failedAttempts: 4 }, now)).toBe(true)
    expect(codeUsable({ ...fresh, failedAttempts: 5 }, now)).toBe(false)
  })
})

describe("senha do painel", () => {
  test("abre o caminho só sem aparelho liberado", () => {
    expect(passwordLoginOpen(0, undefined)).toBe(true)
    expect(passwordLoginOpen(1, undefined)).toBe(false)
    expect(passwordLoginOpen(3, "0")).toBe(false)
  })
  test("ou com ALLOW_PASSWORD_LOGIN=1", () => {
    expect(passwordLoginOpen(3, "1")).toBe(true)
    expect(passwordLoginOpen(3, "true")).toBe(false)
  })
  test("erros 1 a 4 só contam", () => {
    expect(afterWrongPassword(1, now)).toEqual({ loginFailures: 1, loginLockedUntil: null })
    expect(afterWrongPassword(4, now)).toEqual({ loginFailures: 4, loginLockedUntil: null })
  })
  test("o 5º erro seguido bloqueia por 15 minutos e zera a conta", () => {
    expect(PASSWORD_LOCK_MS).toBe(15 * MIN)
    expect(afterWrongPassword(5, now)).toEqual({ loginFailures: 0, loginLockedUntil: new Date(now.getTime() + 15 * MIN) })
  })
  test("minutos de bloqueio que faltam, arredondando para cima", () => {
    expect(passwordLockMinutesLeft(null, now)).toBe(0)
    expect(passwordLockMinutesLeft(new Date(now.getTime() - 1), now)).toBe(0)
    expect(passwordLockMinutesLeft(new Date(now.getTime() + 15 * MIN), now)).toBe(15)
    expect(passwordLockMinutesLeft(new Date(now.getTime() + 61_000), now)).toBe(2)
  })
})

describe("nome do aparelho", () => {
  test.each([
    ["  Celular da Maria ", "Celular da Maria"],
    ["Celular   do  João", "Celular do João"],
    ["", null],
    ["   ", null],
    [42, null],
  ])("normalizeDeviceName(%j) → %j", (input, out) => expect(normalizeDeviceName(input)).toBe(out))
  test("corta em 40 letras", () => expect(normalizeDeviceName("x".repeat(60))).toBe("x".repeat(40)))
})

describe("uso do aparelho", () => {
  test("último uso é gravado no máximo a cada 5 minutos", () => {
    expect(shouldTouchLastSeen(new Date(now.getTime() - 4 * MIN), now)).toBe(false)
    expect(shouldTouchLastSeen(new Date(now.getTime() - 5 * MIN), now)).toBe(true)
  })
  test("o cookie renova quando faltam menos de 6 meses", () => {
    expect(shouldRenewSession(now.getTime() + 200 * DAY, now.getTime())).toBe(false)
    expect(shouldRenewSession(now.getTime() + 183 * DAY, now.getTime())).toBe(false)
    expect(shouldRenewSession(now.getTime() + 181 * DAY, now.getTime())).toBe(true)
  })
})

describe("último uso na lista", () => {
  const tz = "America/Sao_Paulo"
  const at = (iso: string) => new Date(iso)
  const n = at("2026-11-30T23:00:00Z") // 20:00 em São Paulo
  test.each([
    ["2026-11-30T22:55:00Z", "agora há pouco"],
    ["2026-11-30T22:35:00Z", "há 25 min"],
    ["2026-11-30T15:10:00Z", "hoje, 12:10"],
    ["2026-11-30T02:30:00Z", "ontem, 23:30"],
    ["2026-11-28T20:00:00Z", "28/11/2026"],
  ])("%s → %s", (seen, label) => expect(lastSeenLabel(at(seen), n, tz)).toBe(label))
})
