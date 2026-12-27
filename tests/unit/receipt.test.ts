import { describe, expect, test } from "vitest"
import { buildReceipt, buildTestReceipt, type ReceiptOrder } from "@/lib/printing/receipt"
import { renderEscPos, SIZE_COLS, type ReceiptLine, type ReceiptText } from "@/lib/printing/escpos"

const base: ReceiptOrder = {
  number: 18,
  createdAt: "2026-10-27T22:42:00.000Z",
  source: "WEB",
  customerName: "Maria",
  customerPhone: "5517999990000",
  pickup: false,
  address: "Rua das Flores, 123",
  neighborhood: "Centro",
  note: "portão azul",
  paymentMethod: "DINHEIRO",
  changeFor: 50,
  paid: false,
  subtotal: 37,
  deliveryFee: 5,
  total: 42,
  items: [
    { name: "Frango c/ Catupiry", quantity: 2, extras: ["Bacon"], extraPrices: [4], removals: ["Tomate"], fryable: true, lineTotal: 26 },
    { name: "Calabresa", quantity: 1, extras: [], extraPrices: [], fryable: true, lineTotal: 11 },
  ],
}

const textLines = (lines: ReceiptLine[]) => lines.filter((l): l is ReceiptText => "text" in l)
const texts = (lines: ReceiptLine[]) => textLines(lines).map((l) => l.text)
const find = (lines: ReceiptLine[], text: string) => textLines(lines).find((l) => l.text === text)
const EQ = "=".repeat(32)
const DASH = "-".repeat(32)

describe("buildReceipt", () => {
  test.each([
    ["Maria Clara Souza", "Maria"],
    ["  João  Pedro ", "João"],
    ["Ana", "Ana"],
    ["Dona Maria Aparecida", "Dona Maria"],
    ["Sr. José Carlos", "Sr. José"],
    ["Dona", "Dona"],
  ])("do nome %j, o cupom leva só %j", (customerName, printed) => {
    const lines = texts(buildReceipt({ ...base, customerName }, "NEW"))
    expect(lines[lines.indexOf("ENTREGA") + 1]).toBe(printed)
  })

  // O contato salvo no celular da loja nem sempre é nome de gente.
  test.each([
    ["Maria Pastel 🥟", "Maria"],
    ["Dona Cida", "Dona Cida"],
    ["𝓜𝓪𝓻𝓲𝓪 ♡", "Maria"],
    ["~ Zé da moto", "Zé"],
    ["D'Ávila", "D'Ávila"],
    ["Ana 2024", "Ana"],
    // O bairro vem na frente: o cupom leva o último nome.
    ["Centro Maria", "Maria"],
    ["Vila Nova João", "João"],
    ["Jardim das Flores Ana", "Ana"],
    ["Cohab 2 Dona Cida", "Dona Cida"],
    ["Centro Maria da Silva", "Maria"],
    ["Maria Souza", "Souza"],
    ["Jardim", null],
    ["Cliente Rua 7", null],
    ["Tio do gás", null],
    ["Moça da farmácia", null],
    ["Kkkk", null],
    ["17 bis", null],
    ["🥟", null],
  ])("contato %j: o cupom leva %j", (customerName, printed) => {
    const lines = texts(buildReceipt({ ...base, source: "SHORTCUT", customerName, customerPhone: null }, "NEW"))
    expect(lines[lines.indexOf("ENTREGA") + 1]).toBe(printed ?? EQ)
  })

  test("sem nome, o fim do telefone ajuda a achar a conversa", () => {
    const lines = texts(buildReceipt({ ...base, source: "SHORTCUT", customerName: null, customerPhone: "5517999991234" }, "NEW"))
    expect(lines[lines.indexOf("ENTREGA") + 1]).toBe("Final 1234")
  })

  test.each([
    ["Farmácia", "Farmácia"],
    ["Centro Maria", "Maria"],
    ["Dona", "Dona"],
  ])("nome %j lançado no painel: o cupom leva %j", (customerName, printed) => {
    const lines = texts(buildReceipt({ ...base, source: "PANEL", customerName }, "NEW"))
    expect(lines[lines.indexOf("ENTREGA") + 1]).toBe(printed)
  })

  test("pedido novo de entrega, na ordem do cupom", () => {
    const lines = buildReceipt(base, "NEW")
    expect("image" in lines[0]).toBe(true)
    expect(texts(lines)).toEqual([
      "Pedido pelo app · 27/10 19:42",
      "#18",
      "ENTREGA",
      "Maria",
      EQ,
      "2x Frango c/ Catupiry      18,00",
      "   SEM TOMATE",
      "   + Bacon                  8,00",
      "1x Calabresa               11,00",
      EQ,
      "OBS: portão azul",
      DASH,
      "ENTREGAR EM:",
      "Rua das Flores, 123",
      "Centro",
      DASH,
      "Itens                   R$ 37,00",
      "Entrega                  R$ 5,00",
      "TOTAL      42,00",
      "DINHEIRO · TROCO R$ 8,00",
      DASH,
      "Obrigado pela preferência!",
      "Peça: (17) 99608-0208",
      "@japapastel10",
    ])
  })

  test("nome comprido quebra sem empurrar o preço, e acréscimo repetido soma", () => {
    const item = { name: "Carne desfiada c/ Mussarela", quantity: 3, extras: ["Bacon", "Ovo", "Bacon"], extraPrices: [5, 4, 5], fryable: true, lineTotal: 99 }
    const t = texts(buildReceipt({ ...base, items: [item] }, "NEW"))
    const at = t.indexOf(EQ) + 1
    expect(t.slice(at, at + 4)).toEqual([
      "3x Carne desfiada c/       57,00",
      "   Mussarela",
      "   + 2x Bacon              30,00",
      "   + Ovo                   12,00",
    ])
  })

  test("bebida sai por último, numa faixa preta, para não ficar para trás na entrega", () => {
    const coke = { name: "Coca-Cola 2 L", quantity: 2, extras: [], extraPrices: [], fryable: false, lineTotal: 32 }
    const lines = buildReceipt({ ...base, items: [coke, ...base.items] }, "NEW")
    const t = texts(lines)
    const at = t.indexOf("1x Calabresa               11,00") + 1
    expect(t.slice(at, at + 2)).toEqual(["2x Coca-Cola 2 L           32,00", EQ])
    expect(find(lines, "2x Coca-Cola 2 L           32,00")).toMatchObject({ size: "tall", bold: true, invert: true })
    expect(find(lines, "1x Calabresa               11,00")?.invert).toBeUndefined()
  })

  test("tamanhos e inverso do que se lê de longe", () => {
    const lines = buildReceipt(base, "NEW")
    expect(find(lines, "#18")).toMatchObject({ size: "huge", bold: true, invert: true })
    expect(find(lines, "ENTREGA")).toMatchObject({ size: "big", bold: true })
    expect(find(lines, "2x Frango c/ Catupiry      18,00")).toMatchObject({ size: "tall", bold: true })
    expect(find(lines, "   SEM TOMATE")).toMatchObject({ size: "tall", bold: true, invert: true })
    expect(find(lines, "   + Bacon                  8,00")).toMatchObject({ bold: true })
    expect(find(lines, "TOTAL      42,00")).toMatchObject({ size: "big" })
    expect(find(lines, "DINHEIRO · TROCO R$ 8,00")).toMatchObject({ invert: true })
    expect(texts(lines).filter((t) => t.length === 32 && t.startsWith("Itens"))).toHaveLength(1)
  })

  test("lançado no painel, retirada no balcão: sem endereço nem entrega", () => {
    const t = texts(buildReceipt({ ...base, source: "PANEL", pickup: true, customerName: null }, "NEW"))
    expect(t[0]).toBe("Lançado no painel · 27/10 19:42")
    expect(t).toContain("RETIRADA NO BALCÃO")
    expect(t).not.toContain("ENTREGAR EM:")
    expect(t.some((x) => x.startsWith("Entrega"))).toBe(false)
  })

  test("pedido do atalho do iPhone veio do WhatsApp", () => {
    expect(texts(buildReceipt({ ...base, source: "SHORTCUT" }, "NEW"))[0]).toBe("Pedido pelo WhatsApp · 27/10 19:42")
  })

  test("entrega grátis", () => {
    expect(texts(buildReceipt({ ...base, deliveryFee: 0 }, "NEW"))).toContain("Entrega                   grátis")
  })

  test("formas de pagamento", () => {
    const pay = (o: Partial<ReceiptOrder>) => textLines(buildReceipt({ ...base, ...o }, "NEW")).filter((l) => l.invert && l.size === "tall").at(-1)!.text
    expect(pay({ paymentMethod: "PIX", paid: true })).toBe("PIX · PAGO")
    expect(pay({ paymentMethod: "PIX", paid: false })).toBe("PIX")
    expect(pay({ paymentMethod: "CARTAO" })).toBe("CARTÃO · LEVAR MAQUININHA")
    expect(pay({ paymentMethod: "DINHEIRO", changeFor: null })).toBe("DINHEIRO")
    expect(pay({ paymentMethod: null })).toBe("PAGAMENTO A COMBINAR")
  })

  test("ALTERADO: faixa, aviso e resumo depois do logo", () => {
    const lines = buildReceipt(base, "CHANGED", { changeSummary: "+1 Calabresa (sem tomate)" })
    expect(texts(lines).slice(0, 3)).toEqual(["ALTERADO", "JOGUE FORA O CUPOM ANTERIOR", "Mudou: +1 Calabresa (sem tomate)"])
    expect(find(lines, "ALTERADO")).toMatchObject({ size: "big", invert: true })
    expect(texts(buildReceipt(base, "CHANGED", { changeSummary: null })).some((x) => x.startsWith("Mudou:"))).toBe(false)
  })

  test("2a VIA", () => {
    const lines = buildReceipt(base, "COPY")
    expect(texts(lines)[0]).toBe("2a VIA")
    expect(find(lines, "2a VIA")).toMatchObject({ size: "big", invert: true })
  })

  test("CANCELADO: curto, sem logo e sem itens", () => {
    const lines = buildReceipt(base, "CANCELED")
    expect(lines.some((l) => "image" in l)).toBe(false)
    expect(texts(lines)).toEqual(["CANCELADO", "Pedido pelo app · 27/10 19:42", "#18", "ENTREGA", "Maria", "Tire o cupom deste pedido da mesa."])
  })
})

describe("buildTestReceipt", () => {
  test("passa por logo, inverso e todos os tamanhos", () => {
    const lines = buildTestReceipt(new Date("2026-10-27T22:42:00.000Z"))
    expect(lines.some((l) => "image" in l)).toBe(true)
    const sizes = new Set(textLines(lines).map((l) => l.size ?? "normal"))
    expect([...sizes].sort()).toEqual(["big", "huge", "normal", "tall"])
    expect(textLines(lines).some((l) => l.invert)).toBe(true)
    const t = texts(lines)
    expect(t).toContain("12345678901234567890123456789012")
    expect(t).toContain("Teste de impressão · 27/10/2026 19:42")
    expect(t).toContain("   SEM TOMATE")
  })
})

// Larguras físicas: pula os comandos conhecidos e conta os bytes de texto até cada 0x0A, guardando o tamanho em vigor.
function physicalLines(bytes: Uint8Array): { len: number; size: number }[] {
  const out: { len: number; size: number }[] = []
  let cur = 0
  let size = 0
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i]
    if (b === 0x1b) i += bytes[i + 1] === 0x40 ? 2 : 3
    else if (b === 0x1c) i += 2
    else if (b === 0x1d && bytes[i + 1] === 0x76) {
      const w = bytes[i + 4] | (bytes[i + 5] << 8)
      const h = bytes[i + 6] | (bytes[i + 7] << 8)
      i += 8 + w * h
    } else if (b === 0x1d) {
      if (bytes[i + 1] === 0x21) size = bytes[i + 2]
      i += 3
    } else if (b === 0x0a) {
      out.push({ len: cur, size })
      cur = 0
      i++
    } else {
      cur++
      i++
    }
  }
  return out
}

describe("cupom em bytes", () => {
  const widthOf = (size: number) => ({ 0x00: 32, 0x01: 32, 0x11: 16, 0x22: 10 })[size]!

  test("nome e endereço compridos e emoji não estouram a largura de nenhum tamanho", () => {
    const order = {
      ...base,
      customerName: "Maria Aparecida dos Santos Oliveira",
      address: "Avenida Doutor José Bonifácio de Andrada e Silva, 1234, bloco B, apartamento 56",
      note: "sem cebola 😀 por favor, tocar a campainha duas vezes",
    }
    const lines = physicalLines(renderEscPos(buildReceipt(order, "NEW")))
    for (const l of lines) expect(l.len).toBeLessThanOrEqual(widthOf(l.size))
  })

  test("logo em GS v 0 e o cupom inteiro abaixo de 16 KB", () => {
    const bytes = renderEscPos(buildReceipt(base, "NEW"))
    const at = Array.from(bytes).findIndex((b, i) => b === 0x1d && bytes[i + 1] === 0x76)
    expect(Array.from(bytes.slice(at, at + 8))).toEqual([0x1d, 0x76, 0x30, 0x00, 40, 0, 112, 0])
    expect(bytes.length).toBeLessThan(16 * 1024)
    expect(bytes.length).toBeGreaterThan(4480)
  })

  test("SIZE_COLS", () => expect(SIZE_COLS).toEqual({ normal: 32, tall: 32, big: 16, huge: 10 }))
})

test("sem observação nem endereço, nenhuma linha '-' colada na '='", () => {
  const t = texts(buildReceipt({ ...base, pickup: true, note: null }, "NEW"))
  const at = t.lastIndexOf(EQ)
  expect(t[at + 1]).toBe("Itens                   R$ 37,00")
})
