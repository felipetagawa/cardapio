import { describe, expect, test } from "vitest"
import { sanitize, wrap, encodeCp850, COLS, BIG_COLS } from "@/lib/printing/text"

describe("sanitize", () => {
  test("troca aspas, travessão e reticências", () =>
    expect(sanitize("R$ 12,50 “ok” – fim…")).toBe('R$ 12,50 "ok" - fim...'))
  test("remove emoji", () => expect(sanitize("Pastel 😋 de queijo")).toBe("Pastel de queijo"))
  test("NBSP vira espaço", () => expect(sanitize("a  b")).toBe("a b"))
  test("mantém o que o cp850 imprime", () => expect(sanitize("ã º ½")).toBe("ã º ½"))
  test("tira o acento do que o cp850 não tem", () => expect(sanitize("ŝ")).toBe("s"))
  test("euro é removido", () => expect(sanitize("a €")).toBe("a"))
})

describe("encodeCp850", () => {
  test("acentos", () =>
    expect(encodeCp850("ãÃçÇÉéêôõú")).toEqual([0xc6, 0xc7, 0x87, 0x80, 0x90, 0x82, 0x88, 0x93, 0xe4, 0xa3]))
  test("euro vira ?", () => expect(encodeCp850("€")).toEqual([0x3f]))
  test("ascii passa", () => expect(encodeCp850("A z~")).toEqual([0x41, 0x20, 0x7a, 0x7e]))
})

describe("wrap", () => {
  test("quebra no espaço", () =>
    expect(wrap("Rua Sete de Setembro, 1234 - Jardim America", 32)).toEqual(["Rua Sete de Setembro, 1234 -", "Jardim America"]))
  test("palavra longa é cortada", () => expect(wrap("x".repeat(40), 32).map((l) => l.length)).toEqual([32, 8]))
  test("vazio dá uma linha vazia", () => expect(wrap("", 32)).toEqual([""]))
  test("nenhuma linha passa da largura", () => {
    const samples = ["a ".repeat(50), "palavra".repeat(20) + " fim", "Rua das Flores, 123, apto 45, bloco B, Centro, São Paulo"]
    for (const w of [COLS, BIG_COLS]) for (const s of samples) for (const l of wrap(s, w)) expect(l.length).toBeLessThanOrEqual(w)
  })
})
