import { expect, test } from "vitest"
import { businessDay, businessDayRange } from "@/lib/domain/businessDay"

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
