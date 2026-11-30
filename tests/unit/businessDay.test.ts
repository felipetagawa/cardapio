import { expect, test } from "vitest"
import { businessDay } from "@/lib/domain/businessDay"

test.each([
  ["2026-10-27T23:50:00-03:00", "2026-10-27"],
  ["2026-10-28T00:20:00-03:00", "2026-10-27"],
  ["2026-10-28T05:59:00-03:00", "2026-10-27"],
  ["2026-10-28T06:00:00-03:00", "2026-10-28"],
])("%s é do dia de trabalho %s", (iso, day) => {
  expect(businessDay(new Date(iso))).toBe(day)
})
