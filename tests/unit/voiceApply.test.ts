import { describe, expect, test } from "vitest"
import { EMPTY_FORM, formReducer, type FormState } from "@/app/admin/pedido/orderFormState"
import { applyVoiceResult, bumpAdded, undoVoiceAttempt, voiceCardLines } from "@/app/admin/pedido/voiceApply"
import type { VoiceItem, VoiceResult } from "@/lib/voice/validate"

const item = (productId: number, quantity: number, extra: Partial<VoiceItem> = {}): VoiceItem => ({
  productId,
  name: `P${productId}`,
  quantity,
  extraIds: [],
  removals: [],
  heard: "",
  ...extra,
})
const result = (patch: Partial<VoiceResult> = {}): VoiceResult => ({
  items: [],
  problems: [],
  customerName: null,
  phone: null,
  pickup: false,
  address: null,
  paymentMethod: null,
  split: null,
  splitSaid: null,
  changeFor: null,
  paid: false,
  note: null,
  transcript: "",
  ...patch,
})
const withLines = (...lines: [number, number][]): FormState =>
  lines.reduce((s, [productId, quantity]) => formReducer(s, { type: "addLine", productId, quantity, extraIds: [], removals: [] }), EMPTY_FORM)
const qty = (s: FormState) => Object.fromEntries(s.lines.map((l) => [l.key, l.quantity]))

describe("applyVoiceResult", () => {
  test("itens somam nas linhas e a conta guarda quanto a voz pôs em cada uma", () => {
    const out = applyVoiceResult(withLines([1, 2]), result({ items: [item(1, 3), item(2, 1), item(2, 1)] }))
    expect(qty(out.state)).toEqual({ "1:": 5, "2:": 2 })
    expect(out.added).toEqual({ "1:": 3, "2:": 2 })
  })

  test("sem tomate e com acréscimo viram linhas próprias", () => {
    const out = applyVoiceResult(EMPTY_FORM, result({ items: [item(1, 1, { removals: ["Tomate"], extraIds: [9] })] }))
    expect(out.added).toEqual({ [out.state.lines[0].key]: 1 })
    expect(out.state.lines[0]).toMatchObject({ productId: 1, extraIds: [9], removals: ["Tomate"] })
  })

  test("campos vazios são preenchidos e marcados; os já preenchidos ficam", () => {
    const start = { ...EMPTY_FORM, customerName: "João" }
    const out = applyVoiceResult(
      start,
      result({
        customerName: "Maria",
        phone: "17999990000",
        address: { street: "Rua A", number: "10", neighborhood: "Centro", reference: "portão azul", heardStreet: "Rua A", streetCheck: "ok", streetOptions: [] },
        note: "bem passado",
        paymentMethod: "DINHEIRO",
        changeFor: 100,
      })
    )
    expect(out.state).toMatchObject({
      customerName: "João",
      customerPhone: "17999990000",
      addressText: "Rua A",
      addressNumber: "10",
      neighborhood: "Centro",
      note: "bem passado. Ref.: portão azul",
      paymentMethod: "DINHEIRO",
      changeFor: 100,
    })
    expect(out.filled.sort()).toEqual(["address", "customerPhone", "note", "payment"])
    expect(out.addressApplied).toBe(true)
  })

  test("retirada entra e fica marcada", () => {
    const out = applyVoiceResult(EMPTY_FORM, result({ pickup: true }))
    expect(out.state.pickup).toBe(true)
    expect(out.filled).toEqual(["pickup"])
    expect(out.addressApplied).toBe(false)
  })

  test("pedido que já saiu: só os itens", () => {
    const out = applyVoiceResult(EMPTY_FORM, result({ items: [item(1, 1)], customerName: "Maria" }), { locked: true })
    expect(out.state.customerName).toBe("")
    expect(out.filled).toEqual([])
    expect(qty(out.state)).toEqual({ "1:": 1 })
  })
})

describe("undoVoiceAttempt", () => {
  test("tira o que a voz somou e deixa o que foi posto à mão", () => {
    const applied = applyVoiceResult(withLines([1, 2]), result({ items: [item(1, 3), item(2, 1)] }))
    const back = undoVoiceAttempt(applied.state, applied.added, applied.filled)
    expect(qty(back)).toEqual({ "1:": 2 })
  })

  test("nunca passa de zero: linha já diminuída à mão some sem erro", () => {
    const applied = applyVoiceResult(EMPTY_FORM, result({ items: [item(1, 3)] }))
    const lowered = formReducer(formReducer(applied.state, { type: "lineQty", key: "1:", delta: -1 }), { type: "lineQty", key: "1:", delta: -1 })
    expect(qty(undoVoiceAttempt(lowered, applied.added, []))).toEqual({})
  })

  test("linha que mudou de chave (turbinou) ou sumiu fica como está", () => {
    const applied = applyVoiceResult(EMPTY_FORM, result({ items: [item(1, 1)] }))
    const turbo = formReducer(applied.state, { type: "toggleExtra", key: "1:", extraId: 9 })
    expect(qty(undoVoiceAttempt(turbo, applied.added, []))).toEqual({ "1:9": 1 })
  })

  test("limpa só os campos que a voz preencheu e ainda estão marcados", () => {
    const applied = applyVoiceResult(
      { ...EMPTY_FORM, customerName: "João" },
      result({
        customerName: "Maria",
        phone: "17999990000",
        address: { street: "Rua A", number: "10", neighborhood: "Centro", reference: "", heardStreet: "Rua A", streetCheck: "ok", streetOptions: [] },
        note: "bem passado",
        paymentMethod: "PIX",
        paid: true,
      })
    )
    // O Felipe mexeu no telefone: ele sai da lista e fica.
    const filled = applied.filled.filter((f) => f !== "customerPhone")
    const back = undoVoiceAttempt(applied.state, applied.added, filled)
    expect(back).toMatchObject({
      customerName: "João",
      customerPhone: "17999990000",
      addressText: "",
      addressNumber: "",
      place: null,
      neighborhood: "",
      note: "",
      paymentMethod: null,
      split: null,
      changeFor: null,
      paid: false,
    })
  })

  test("retirada marcada pela voz volta para entrega", () => {
    const applied = applyVoiceResult(EMPTY_FORM, result({ pickup: true }))
    expect(undoVoiceAttempt(applied.state, applied.added, applied.filled).pickup).toBe(false)
  })

  test("entender de novo: desfazer e aplicar o novo substitui a tentativa anterior", () => {
    const first = applyVoiceResult(withLines([5, 1]), result({ items: [item(1, 3)], paymentMethod: "CARTAO", customerName: "Mara" }))
    const back = undoVoiceAttempt(first.state, first.added, first.filled)
    const second = applyVoiceResult(back, result({ items: [item(1, 1)], paymentMethod: "PIX", customerName: "Maria" }))
    expect(qty(second.state)).toEqual({ "5:": 1, "1:": 1 })
    expect(second.state).toMatchObject({ paymentMethod: "PIX", customerName: "Maria" })
  })
})

describe("bumpAdded", () => {
  test("soma e tira, sem ficar negativo; zero sai da conta", () => {
    expect(bumpAdded({ "1:": 2 }, "1:", 1)).toEqual({ "1:": 3 })
    expect(bumpAdded({ "1:": 1 }, "1:", -1)).toEqual({})
    expect(bumpAdded({}, "1:", -1)).toEqual({})
    expect(bumpAdded({}, "2:", 2)).toEqual({ "2:": 2 })
  })
})

describe("voiceCardLines", () => {
  test("itens iguais viram uma linha do card; diferentes ficam separados", () => {
    const lines = voiceCardLines([item(1, 1), item(1, 2), item(1, 1, { removals: ["Tomate"] }), item(2, 1)])
    expect(lines.map((l) => [l.key, l.heardQuantity])).toEqual([
      ["1:", 3],
      [lines[1].key, 1],
      ["2:", 1],
    ])
    expect(lines[1]).toMatchObject({ productId: 1, name: "P1", removals: ["Tomate"] })
  })
})

describe("removeLine", () => {
  test("lixeira tira a linha inteira", () => {
    expect(qty(formReducer(withLines([1, 3], [2, 1]), { type: "removeLine", key: "1:" }))).toEqual({ "2:": 1 })
  })
})

describe("Entender de novo várias vezes seguidas", () => {
  test("três vezes seguidas e depois Falar mais: troca a cada vez e só o Falar mais soma", () => {
    const manual = withLines([5, 4]) // 4 sabores postos à mão antes da voz
    const attempt = (s: FormState, r: VoiceResult, prev?: { added: Record<string, number>; filled: string[] }) =>
      applyVoiceResult(prev ? undoVoiceAttempt(s, prev.added, prev.filled as never) : s, r)
    const a = attempt(manual, result({ items: [item(1, 2), item(2, 1)] }))
    const b = attempt(a.state, result({ items: [item(1, 3), item(2, 1)] }), a)
    const c = attempt(b.state, result({ items: [item(1, 2), item(2, 1)] }), b)
    const d = attempt(c.state, result({ items: [item(1, 2), item(2, 1)] }), c)
    expect(qty(d.state)).toEqual({ "5:": 4, "1:": 2, "2:": 1 })
    const more = attempt(d.state, result({ items: [item(3, 1)] }))
    expect(qty(more.state)).toEqual({ "5:": 4, "1:": 2, "2:": 1, "3:": 1 })
  })
})
