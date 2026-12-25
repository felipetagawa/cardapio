import { describe, expect, test } from "vitest"
import { heldNote, heldSentence } from "@/app/admin/fila/heldView"

const at = "2026-12-24T22:42:00.000Z" // 19:42 na loja
const print = { id: 1, who: "Maria", missing: ["falta o número da casa"], failed: false, warnings: [] as string[], note: null as string | null, at }

describe("faixa dos prints", () => {
  test("diz de quem é e o que falta", () => {
    expect(heldSentence(print)).toBe("Maria: falta o número da casa")
    expect(heldSentence({ ...print, missing: ["falta o número da casa", "qual o sabor?"] })).toBe("Maria: falta o número da casa; qual o sabor?")
  })
  test("sem nome no topo da conversa, vai a hora do print", () => {
    expect(heldSentence({ ...print, who: null })).toBe("Print das 19:42: falta o número da casa")
  })
  test("conferência e print não lido", () => {
    expect(heldSentence({ ...print, missing: [] })).toBe("Maria: confira e lance")
    expect(heldSentence({ ...print, who: null, missing: [], failed: true })).toBe("Print das 19:42 não foi lido. Veja se o pedido já entrou.")
  })
  test("print sem nada para abrir: diz o que aconteceu", () => {
    const empty = { ...print, missing: [], note: "não achei pedido" }
    expect(heldSentence(empty)).toBe("Maria: não achei pedido")
    expect(heldSentence({ ...empty, who: null })).toBe("Print das 19:42: não achei pedido")
    expect(heldSentence({ ...empty, note: "esse já entrou, é o nº 12", warnings: ["Diz que pagou: confira o Pix."] })).toBe(
      "Maria: esse já entrou, é o nº 12. Diz que pagou: confira o Pix."
    )
  })
  test("os avisos de Pix e troco vêm depois", () => {
    const paid = ["Diz que pagou: confira o Pix."]
    expect(heldSentence({ ...print, missing: [], warnings: paid })).toBe("Maria: confira e lance. Diz que pagou: confira o Pix.")
    expect(heldSentence({ ...print, missing: ["qual o sabor?"], warnings: ["Confira o troco."] })).toBe("Maria: qual o sabor? Confira o troco.")
    expect(heldNote("Maria", [], paid)).toBe("Do print de Maria: confira e salve. Diz que pagou: confira o Pix.")
    expect(heldNote("Maria", ["já tem o nº 12"], paid)).toBe("Maria já tem o nº 12. Salvar aqui cria outro pedido. Diz que pagou: confira o Pix.")
  })

  test("o aviso no topo da tela de lançar", () => {
    expect(heldNote("Maria", ["falta o número da casa"])).toBe("Do print de Maria: falta o número da casa.")
    expect(heldNote(null, ["qual o sabor?"])).toBe("Do print: qual o sabor?")
    expect(heldNote("Maria", [])).toBe("Do print de Maria: confira e salve.")
    expect(heldNote("Maria", ["já tem o nº 12"])).toBe("Maria já tem o nº 12. Salvar aqui cria outro pedido.")
  })
})
