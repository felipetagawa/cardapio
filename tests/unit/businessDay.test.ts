import { describe, expect, test } from "vitest"
import { businessDay, businessDayRange, capDayRange, weekendRange } from "@/lib/domain/businessDay"

test.each([
  ["2026-10-27T23:50:00-03:00", "2026-10-27"],
  ["2026-10-28T00:20:00-03:00", "2026-10-27"],
  ["2026-10-28T05:59:00-03:00", "2026-10-27"],
  ["2026-10-28T06:00:00-03:00", "2026-10-28"],
])("%s é do dia de trabalho %s", (iso, day) => {
  expect(businessDay(new Date(iso))).toBe(day)
})

test("o intervalo de um dia vai das 6h até as 6h do dia seguinte", () => {
  const r = businessDayRange("2026-10-31")!
  expect(r.from.toISOString()).toBe("2026-10-31T09:00:00.000Z")
  expect(r.to.toISOString()).toBe("2026-11-01T09:00:00.000Z")
})

test("o intervalo de vários dias termina nas 6h depois do último", () => {
  const r = businessDayRange("2026-10-30", "2026-10-31")!
  expect(r.from.toISOString()).toBe("2026-10-30T09:00:00.000Z")
  expect(r.to.toISOString()).toBe("2026-11-01T09:00:00.000Z")
})

test.each([
  ["lixo", undefined],
  ["2026-13-45", undefined],
  ["2026-10-31", "2026-10-30"],
])("data inválida ou invertida dá null: %s %s", (a, b) => {
  expect(businessDayRange(a, b)).toBeNull()
})

test.each([
  ["2026-12-24", "quinta"],
  ["2026-12-26", "sábado"],
  ["2026-12-27", "domingo"],
  ["2026-12-28", "segunda: o que acabou de passar"],
  ["2026-12-30", "quarta"],
])("fim de semana de quinta a domingo, visto em %s (%s)", (day) => {
  expect(weekendRange(day)).toEqual({ first: "2026-12-24", last: "2026-12-27" })
})

describe("capDayRange", () => {
  test("período curto fica como está", () => {
    expect(capDayRange("2026-11-01", "2026-11-30", 62)).toEqual({ first: "2026-11-01", last: "2026-11-30", cut: false })
  })
  test("62 dias exatos ainda cabem", () => {
    expect(capDayRange("2026-10-01", "2026-12-01", 62)).toEqual({ first: "2026-10-01", last: "2026-12-01", cut: false })
  })
  test("período longo fica com os últimos 62 dias", () => {
    expect(capDayRange("2025-01-01", "2026-11-30", 62)).toEqual({ first: "2026-09-30", last: "2026-11-30", cut: true })
  })
})
