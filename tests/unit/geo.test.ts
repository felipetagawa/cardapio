import { expect, test } from "vitest"
import { distanceMeters, formatDistance } from "@/lib/domain/geo"
test("mesmo ponto", () => expect(distanceMeters({ lat: -21.05, lng: -49.69 }, { lat: -21.05, lng: -49.69 })).toBe(0))
test("0,009° de latitude ≈ 1 km", () => expect(distanceMeters({ lat: -21.05, lng: -49.69 }, { lat: -21.041, lng: -49.69 })).toBeCloseTo(1000.8, 0))
test.each([[400, "400 m"], [987, "990 m"], [1440, "1,4 km"], [3200, "3,2 km"]])("%d m → %s", (m, s) => expect(formatDistance(m)).toBe(s))
