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
