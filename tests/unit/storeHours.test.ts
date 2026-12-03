import { expect, test } from "vitest"
import { STORE_HOURS_LABEL, inStationWindow, msUntilStationWindow } from "@/lib/domain/storeHours"
import { idlePollMs, stationOfflineLimitMs, stationPollMs } from "@/lib/printing/schedule"

// 2026-12-02 é quarta; 03 quinta; 06 domingo; 07 segunda.
const sp = (iso: string) => new Date(`${iso}-03:00`)
const MIN = 60_000

test("o texto do site sai do mesmo horário", () => {
  expect(STORE_HOURS_LABEL).toBe("Quinta a domingo · 18:00 às 23:00")
})

test.each([
  ["2026-12-02T23:00:00", false], // quarta 23:00
  ["2026-12-03T16:59:59", false], // quinta 16:59
  ["2026-12-03T17:00:00", true], // quinta 17:00: uma hora antes de abrir
  ["2026-12-04T03:00:00", false], // sexta de madrugada
  ["2026-12-05T20:00:00", true], // sábado
  ["2026-12-06T23:59:00", true], // domingo 23:59
  ["2026-12-07T00:00:00", false], // segunda 00:00
])("%s dentro da janela: %s", (iso, inside) => {
  expect(inStationWindow(sp(iso))).toBe(inside)
})

test("tempo até a próxima janela", () => {
  expect(msUntilStationWindow(sp("2026-12-03T16:59:00"))).toBe(MIN)
  expect(msUntilStationWindow(sp("2026-12-03T16:59:30.500"))).toBe(29_500)
  expect(msUntilStationWindow(sp("2026-12-03T17:00:00"))).toBe(0)
  expect(msUntilStationWindow(sp("2026-12-02T23:00:00"))).toBe(18 * 60 * MIN) // quarta 23:00 → quinta 17:00
  expect(msUntilStationWindow(sp("2026-12-07T00:00:00"))).toBe((3 * 24 + 17) * 60 * MIN) // segunda → quinta
  expect(msUntilStationWindow(sp("2026-12-04T03:00:00"))).toBe(14 * 60 * MIN) // sexta 03:00 → 17:00
})

test("loja aberta ou com cupom na fila: 1,5 s em qualquer horário", () => {
  expect(stationPollMs(sp("2026-12-02T10:00:00"), true)).toBe(1500)
  expect(stationPollMs(sp("2026-12-03T20:00:00"), true)).toBe(1500)
})

test("loja fechada: 60 s na janela, 30 min fora, sem passar das 17:00", () => {
  expect(idlePollMs(sp("2026-12-03T17:00:00"))).toBe(MIN)
  expect(idlePollMs(sp("2026-12-06T23:59:00"))).toBe(MIN)
  expect(idlePollMs(sp("2026-12-07T00:00:00"))).toBe(30 * MIN)
  expect(idlePollMs(sp("2026-12-02T23:00:00"))).toBe(30 * MIN)
  expect(idlePollMs(sp("2026-12-03T16:40:00"))).toBe(20 * MIN)
  expect(idlePollMs(sp("2026-12-03T16:59:00"))).toBe(MIN)
  expect(idlePollMs(sp("2026-12-03T16:59:59.800"))).toBe(1000) // a placa não aceita menos de 1 s
  expect(stationPollMs(sp("2026-12-03T16:40:00"), false)).toBe(20 * MIN)
})

test("limite de sem internet acompanha o intervalo que a estação recebeu", () => {
  // Na janela: como antes (90 s aberta, 5 min fechada).
  expect(stationOfflineLimitMs(sp("2026-12-03T19:00:00"), true)).toBe(90_000)
  expect(stationOfflineLimitMs(sp("2026-12-03T19:00:00"), false)).toBe(300_000)
  // Fora da janela, dormindo 30 min: aberta espera a consulta inteira; fechada tolera perder uma.
  expect(stationOfflineLimitMs(sp("2026-12-02T10:00:00"), true)).toBe(30 * MIN + 30_000)
  expect(stationOfflineLimitMs(sp("2026-12-02T10:00:00"), false)).toBe(60 * MIN + 30_000)
  // Às 16:58 recebeu 2 min: o limite não fica no de 30 min.
  expect(stationOfflineLimitMs(sp("2026-12-03T16:58:00"), false)).toBe(300_000)
})

import { nextOpeningLabel } from "@/lib/domain/storeHours"
test.each([
  ["2026-12-02T23:00:00", "Abrimos amanhã às 18h"], // quarta à noite
  ["2026-12-03T10:00:00", "Abrimos hoje às 18h"], // quinta de manhã
  ["2026-12-03T20:00:00", null], // quinta no horário: pausa manual, sem prometer horário
  ["2026-12-06T23:30:00", "Abrimos quinta às 18h"], // domingo depois de fechar
  ["2026-12-07T12:00:00", "Abrimos quinta às 18h"], // segunda
])("%s → %s", (iso, label) => {
  expect(nextOpeningLabel(sp(iso))).toBe(label)
})
