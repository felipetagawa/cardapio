// tests/unit/dispatch.test.ts
import { expect, test } from "vitest"
import { brlShort, dispatchList, joinNumbers, leavingState, mapsLink, selectionSummary } from "@/app/admin/saida/dispatch"
import type { QueueOrder } from "@/lib/orders/types"
const o = (over: Partial<QueueOrder>) => ({
  id: 1, number: 1, businessDay: "2026-10-27", stage: "READY", source: "PANEL", createdAt: "2026-10-27T22:00:00.000Z", customerName: null, customerPhone: null,
  pickup: false, address: "Rua", neighborhood: null, lat: -21.05, lng: -49.69, addressNeedsCheck: false, note: null, paymentMethod: "PIX",
  split: null, changeFor: null, paid: false, subtotal: 30, deliveryFee: 0, total: 30, pinned: false, printed: true, altered: false, everChanged: false,
  lastChange: null, items: [], ...over,
}) as QueueOrder

const a = o({ id: 15, number: 15, createdAt: "2026-10-27T21:00:00.000Z", lat: -21.040, lng: -49.680 })
const b = o({ id: 16, number: 16, createdAt: "2026-10-27T21:10:00.000Z", lat: -21.060, lng: -49.710 })
const c = o({ id: 20, number: 20, stage: "QUEUED", createdAt: "2026-10-27T21:30:00.000Z", lat: -21.0405, lng: -49.6820 })
const d = o({ id: 21, number: 21, lat: null, lng: null, addressNeedsCheck: true })
const pick = o({ id: 30, number: 30, pickup: true })
const NOW = Date.parse("2026-10-27T21:15:00.000Z")

test("duas formas: leva o troco da parte em dinheiro e a maquininha da parte em cartão", () => {
  const both = o({ paymentMethod: "CARTAO", total: 30, changeFor: 50, split: { method: "DINHEIRO", amount: 10 } })
  expect(selectionSummary([both])).toMatchObject({ changeTotal: 40, needsCardMachine: true })
})

test("sem seleção: mais antigo primeiro, retirada fora", () => {
  expect(dispatchList([b, a, c, d, pick], [], NOW).map((r) => r.order.number)).toEqual([15, 16, 20, 21])
})
test("com seleção: o que está na cozinha perto do #15 vem antes do pronto do outro lado; sem ponto vai pro fim", () => {
  const rows = dispatchList([a, b, c, d], [15], NOW)
  expect(rows.map((r) => r.order.number)).toEqual([15, 20, 16, 21])
  expect(rows[1]).toMatchObject({ selectable: false, nearOf: 15 })
  expect(rows[3].distanceLabel).toBeNull()
})
test("troco e maquininha", () => {
  expect(selectionSummary([o({ paymentMethod: "DINHEIRO", total: 30, changeFor: 50 }), o({ paymentMethod: "CARTAO" })]))
    .toEqual({ count: 2, changeTotal: 20, needsCardMachine: true })
})
test("atrasado sobe para o topo dos outros, mesmo longe", () => {
  const now = Date.parse("2026-10-27T21:35:00.000Z") // o #16 espera há 25 min, o #20 há 5
  const rows = dispatchList([a, b, c, d], [15], now)
  expect(rows.map((r) => r.order.number)).toEqual([15, 16, 20, 21])
  expect(rows[1]).toMatchObject({ late: true, minutes: 25 })
})

// Além do que a tarefa pede: casos de borda da mesma lógica.
test("distância e 'perto do' saem do selecionado mais próximo; na rua e rascunho não entram", () => {
  const e = o({ id: 22, number: 22, createdAt: "2026-10-27T21:05:00.000Z", lat: -21.061, lng: -49.711 })
  const out = o({ id: 23, number: 23, stage: "OUT" })
  const draft = o({ id: 24, number: 24, stage: "DRAFT" })
  const rows = dispatchList([a, b, c, e, out, draft], [15, 22], NOW)
  expect(rows.map((r) => r.order.number)).toEqual([15, 22, 16, 20])
  expect(rows[2]).toMatchObject({ nearOf: 22, distanceLabel: "150 m" })
  expect(rows[0]).toMatchObject({ distanceLabel: null, nearOf: null, selectable: true })
})
test("pedido na cozinha não conta como selecionado", () => {
  const rows = dispatchList([a, b, c], [20], NOW)
  expect(rows.map((r) => r.order.number)).toEqual([15, 16, 20])
  expect(rows.every((r) => r.distanceLabel === null)).toBe(true)
})
test("já pago não pede troco nem maquininha", () => {
  expect(selectionSummary([o({ paymentMethod: "DINHEIRO", total: 30, changeFor: 50, paid: true }), o({ paymentMethod: "CARTAO", paid: true })]))
    .toEqual({ count: 2, changeTotal: 0, needsCardMachine: false })
  expect(selectionSummary([o({ paymentMethod: "DINHEIRO", total: 21.5, changeFor: 50 }), o({ paymentMethod: "DINHEIRO", total: 33.3, changeFor: 40 })]).changeTotal)
    .toBe(35.2)
})
test("link do Maps: ponto quando tem, endereço quando não tem", () => {
  expect(mapsLink(a)).toBe("https://www.google.com/maps/search/?api=1&query=-21.04,-49.68")
  expect(mapsLink(o({ lat: null, lng: null, address: "Rua São João, 88", neighborhood: "Centro" }))).toBe(
    "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Rua São João, 88, Centro, José Bonifácio - SP")
  )
})
test("valores e números para o rodapé", () => {
  expect(brlShort(20)).toBe("R$ 20")
  expect(brlShort(20.5)).toBe("R$ 20,50")
  expect(joinNumbers([15])).toBe("#15")
  expect(joinNumbers([15, 18])).toBe("#15 e #18")
  expect(joinNumbers([15, 18, 21])).toBe("#15, #18 e #21")
})

test("atrasado na cozinha não pula na frente dos prontos: fica pela distância, com a etiqueta", () => {
  // O #20 está na cozinha há 25 min e longe; o #22 está pronto há 10 min, perto do #15.
  const kitchenFar = o({ ...c, lat: -21.07, lng: -49.72 })
  const readyNear = o({ id: 22, number: 22, createdAt: "2026-10-27T21:45:00.000Z", lat: -21.0405, lng: -49.6815 })
  const rows = dispatchList([a, kitchenFar, readyNear], [15], Date.parse("2026-10-27T21:55:00.000Z"))
  expect(rows.map((r) => r.order.number)).toEqual([15, 22, 20])
  expect(rows[2]).toMatchObject({ selectable: false, late: true, minutes: 25 })
  expect(rows[1]).toMatchObject({ selectable: true, late: false })
})

test("rodapé depois de sair: espera a lista, mostra os avisos e não trava quando um pedido é desfeito", () => {
  const ready = (x: QueueOrder) => ({ ...x, stage: "READY" as const })
  const out = (x: QueueOrder) => ({ ...x, stage: "OUT" as const })
  const leaving = [15, 16]
  // Saiu: o servidor já diz "na rua", a tela ainda mostra "pronto" (o dedo não parou).
  expect(leavingState(leaving, [out(a), out(b)], [ready(a), ready(b)])).toEqual({ settling: true, out: [] })
  // A tela trocou: os dois avisos aparecem.
  expect(leavingState(leaving, [out(a), out(b)], [out(a), out(b)]).settling).toBe(false)
  expect(leavingState(leaving, [out(a), out(b)], [out(a), out(b)]).out.map((x) => x.number)).toEqual([15, 16])
  // "Não saiu" no #15: no servidor já é pronto; a tela ainda segura o "na rua". Nada trava.
  expect(leavingState(leaving, [ready(a), out(b)], [out(a), out(b)]).settling).toBe(false)
  // A tela trocou: sobra o aviso do #16, e o #15 pode ser marcado de novo.
  expect(leavingState(leaving, [ready(a), out(b)], [ready(a), out(b)])).toEqual({ settling: false, out: [out(b)] })
  // Desfeito antes de a tela chegar a mostrar "na rua": também não trava.
  expect(leavingState(leaving, [ready(a), ready(b)], [ready(a), ready(b)])).toEqual({ settling: false, out: [] })
  expect(leavingState(null, [out(a)], [ready(a)])).toEqual({ settling: false, out: [] })
})

test("pedido que sobrou de outro dia traz a data", () => {
  const old = o({ id: 40, number: 3, businessDay: "2026-10-26", createdAt: "2026-10-26T23:00:00.000Z" })
  const rows = dispatchList([old, a], [], NOW)
  expect(rows.map((r) => [r.order.number, r.fromDay])).toEqual([[3, "26/10"], [15, null]])
})
