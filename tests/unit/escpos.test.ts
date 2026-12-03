import { describe, expect, test } from "vitest"
import { renderEscPos, toBase64, CONFIRM_COMMAND } from "@/lib/printing/escpos"

function indexOfSeq(hay: Uint8Array, seq: number[]): number {
  for (let i = 0; i + seq.length <= hay.length; i++) if (seq.every((b, j) => hay[i + j] === b)) return i
  return -1
}

describe("renderEscPos", () => {
  test("cabeçalho e rodapé", () => {
    const b = Array.from(renderEscPos([{ text: "Oi" }]))
    expect(b.slice(0, 7)).toEqual([0x1b, 0x40, 0x1c, 0x2e, 0x1b, 0x74, 0x02])
    expect(b.slice(-7)).toEqual([0x0a, 0x0a, 0x0a, 0x0a, 0x1d, 0x72, 0x01])
  })
  test("linha grande, negrito e centralizada", () => {
    const b = renderEscPos([{ text: "#18", size: "big", bold: true, align: "center" }])
    expect(indexOfSeq(b, [0x1b, 0x61, 1, 0x1b, 0x45, 1, 0x1d, 0x21, 0x11, 0x23, 0x31, 0x38, 0x0a])).toBeGreaterThan(-1)
  })
  test("linha grande de 20 letras vira 2 linhas (16 + 4)", () => {
    const b = Array.from(renderEscPos([{ text: "a".repeat(20), size: "big" }]))
    const body = b.slice(7, b.length - 9 - 4 - 3)
    const feeds = body.filter((x) => x === 0x0a).length
    expect(feeds).toBe(2)
    expect(indexOfSeq(Uint8Array.from(b), [...Array(16).fill(0x61), 0x0a, ...Array(4).fill(0x61), 0x0a])).toBeGreaterThan(-1)
  })
  test("acentos em cp850", () =>
    expect(indexOfSeq(renderEscPos([{ text: "Pão" }]), [0x50, 0xc6, 0x6f, 0x0a])).toBeGreaterThan(-1))
  test("feedLines", () => {
    const b = Array.from(renderEscPos([{ text: "x" }], { feedLines: 2 }))
    expect(b.slice(-5)).toEqual([0x0a, 0x0a, 0x1d, 0x72, 0x01])
  })
})

describe("toBase64 e confirmação", () => {
  test("base64", () => expect(toBase64(Uint8Array.from([0x1b, 0x40]))).toBe("G0A="))
  test("CONFIRM_COMMAND", () => expect(CONFIRM_COMMAND).toEqual([0x1d, 0x72, 0x01]))
})

describe("tamanhos, inverso e imagem", () => {
  test("huge e tall", () => {
    expect(indexOfSeq(renderEscPos([{ text: "#1", size: "huge" }]), [0x1d, 0x21, 0x22])).toBeGreaterThan(-1)
    expect(indexOfSeq(renderEscPos([{ text: "x", size: "tall" }]), [0x1d, 0x21, 0x01])).toBeGreaterThan(-1)
  })
  test("inverso liga e desliga, e completa a linha com espaços", () => {
    const b = renderEscPos([{ text: "SEM TOMATE", size: "tall", invert: true }], { invert: true })
    const on = indexOfSeq(b, [0x1d, 0x42, 0x01])
    expect(on).toBeGreaterThan(-1)
    expect(indexOfSeq(b, [0x1d, 0x42, 0x00])).toBeGreaterThan(on)
    expect(indexOfSeq(b, [...Array.from("SEM TOMATE").map((c) => c.charCodeAt(0)), ...Array(22).fill(0x20), 0x0a])).toBeGreaterThan(-1)
  })
  test("inverso centralizado fica no meio da faixa", () => {
    const b = renderEscPos([{ text: "#18", size: "huge", align: "center", invert: true }], { invert: true })
    expect(indexOfSeq(b, [0x20, 0x20, 0x20, 0x23, 0x31, 0x38, 0x20, 0x20, 0x20, 0x20, 0x0a])).toBeGreaterThan(-1)
  })
  test("sem inverso na impressora: nenhum GS B, vira negrito grande", () => {
    const b = renderEscPos([{ text: "SEM TOMATE", size: "tall", invert: true }], { invert: false })
    expect(indexOfSeq(b, [0x1d, 0x42])).toBe(-1)
    expect(indexOfSeq(b, [0x1b, 0x45, 1, 0x1d, 0x21, 0x11])).toBeGreaterThan(-1)
  })
  test("imagem em GS v 0", () => {
    const b = Array.from(renderEscPos([{ image: { widthBytes: 2, height: 1, data: Buffer.from([0xff, 0x0f]).toString("base64") } }]))
    expect(indexOfSeq(Uint8Array.from(b), [0x1d, 0x76, 0x30, 0x00, 2, 0, 1, 0, 0xff, 0x0f])).toBeGreaterThan(-1)
  })
})

describe("espaços mantidos (pre)", () => {
  test("colunas e recuo mantêm os espaços", () => {
    const b = renderEscPos([{ text: "Itens       R$ 9,00", pre: true }, { text: "   + Bacon", pre: true }])
    expect(indexOfSeq(b, [...Array.from("Itens       R$ 9,00").map((c) => c.charCodeAt(0)), 0x0a])).toBeGreaterThan(-1)
    expect(indexOfSeq(b, [0x20, 0x20, 0x20, 0x2b, 0x20, 0x42])).toBeGreaterThan(-1)
  })
  test("sem pre, espaços repetidos viram um", () => {
    const b = renderEscPos([{ text: "a   b" }])
    expect(indexOfSeq(b, [0x61, 0x20, 0x62, 0x0a])).toBeGreaterThan(-1)
  })
})
