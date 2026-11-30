import { describe, expect, test } from "vitest"
import { applyAction, isComplete, resolveStageAfterEdit, InvalidTransitionError, ItemsLockedError, OrderClosedError } from "@/lib/domain/stage"

describe("isComplete", () => {
  test("item + endereço", () => expect(isComplete({ itemCount: 1, pickup: false, address: "Rua A, 1" })).toBe(true))
  test("retirada dispensa endereço", () => expect(isComplete({ itemCount: 1, pickup: true, address: null })).toBe(true))
  test("sem endereço", () => expect(isComplete({ itemCount: 2, pickup: false, address: "  " })).toBe(false))
  test("sem item", () => expect(isComplete({ itemCount: 0, pickup: true, address: null })).toBe(false))
})

describe("resolveStageAfterEdit", () => {
  test("rascunho completo entra na fila", () => expect(resolveStageAfterEdit("DRAFT", { complete: true, itemsChanged: true })).toBe("QUEUED"))
  test("na fila sem endereço volta a rascunho", () => expect(resolveStageAfterEdit("QUEUED", { complete: false, itemsChanged: false })).toBe("DRAFT"))
  test("pronto que ganha item volta para a fila", () => expect(resolveStageAfterEdit("READY", { complete: true, itemsChanged: true })).toBe("QUEUED"))
  test("pronto com mudança só de pagamento continua pronto", () => expect(resolveStageAfterEdit("READY", { complete: true, itemsChanged: false })).toBe("READY"))
  test("saiu não aceita mudança de itens", () => expect(() => resolveStageAfterEdit("OUT", { complete: true, itemsChanged: true })).toThrow(ItemsLockedError))
  test("saiu aceita mudança de pagamento", () => expect(resolveStageAfterEdit("OUT", { complete: true, itemsChanged: false })).toBe("OUT"))
  test("entregue não aceita edição", () => expect(() => resolveStageAfterEdit("DELIVERED", { complete: true, itemsChanged: false })).toThrow(OrderClosedError))
})

describe("applyAction", () => {
  test.each([
    ["QUEUED", "ready", false, "READY"],
    ["READY", "unready", false, "QUEUED"],
    ["READY", "dispatch", false, "OUT"],
    ["READY", "dispatch", true, "PICKED_UP"],
    ["OUT", "undispatch", false, "READY"],
    ["OUT", "deliver", false, "DELIVERED"],
    ["DRAFT", "cancel", false, "CANCELED"],
    ["PICKED_UP", "unpickup", true, "READY"],
    ["DELIVERED", "undeliver", false, "OUT"],
  ] as const)("%s + %s (retirada=%s) → %s", (from, action, pickup, to) => {
    expect(applyAction(from, action, pickup)).toBe(to)
  })
  test("rascunho não fica pronto", () => expect(() => applyAction("DRAFT", "ready", false)).toThrow(InvalidTransitionError))
  test("entregue não cancela", () => expect(() => applyAction("DELIVERED", "cancel", false)).toThrow(InvalidTransitionError))
  test("desfazer retirada só vale para retirado", () => {
    expect(() => applyAction("READY", "unpickup", true)).toThrow(InvalidTransitionError)
    expect(() => applyAction("DELIVERED", "unpickup", false)).toThrow(InvalidTransitionError)
  })
  test("desfazer entrega só vale para entregue", () => {
    expect(() => applyAction("OUT", "undeliver", false)).toThrow(InvalidTransitionError)
    expect(() => applyAction("CANCELED", "undeliver", false)).toThrow(InvalidTransitionError)
  })
})
