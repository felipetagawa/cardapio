import { describe, expect, test } from "vitest"
import { buildReceipt, buildTestReceipt, type ReceiptOrder } from "@/lib/printing/receipt"
import { renderEscPos } from "@/lib/printing/escpos"

const base: ReceiptOrder = {
  number: 18,
  createdAt: "2026-10-27T22:42:00.000Z",
  customerName: "Maria",
  pickup: false,
  address: "Rua das Flores, 123",
  neighborhood: "Centro",
  note: "sem cebola",
  paymentMethod: "DINHEIRO",
  changeFor: 50,
  paid: false,
  deliveryFee: 5,
  total: 42,
  items: [
    { name: "Frango c/ Catupiry", quantity: 2, extras: ["Bacon"] },
    { name: "Calabresa", quantity: 1, extras: [] },
  ],
}

const texts = (l: { text: string }[]) => l.map((x) => x.text)
const SEP = "-".repeat(32)

// Mede só o texto imprimível: pula os comandos ESC/GS/FS conhecidos e conta bytes até cada 0x0A.
function physicalLineLengths(bytes: Uint8Array): number[] {
  const lens: number[] = []
  let cur = 0
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i]
    if (b === 0x1b) {
      i += bytes[i + 1] === 0x40 ? 2 : 3
    } else if (b === 0x1c) i += 2
    else if (b === 0x1d) i += 3
    else if (b === 0x0a) {
      lens.push(cur)
      cur = 0
      i++
    } else {
      cur++
      i++
    }
  }
  return lens
}

describe("buildReceipt", () => {
  test("pedido novo de entrega", () => {
    expect(texts(buildReceipt(base, "NEW"))).toEqual([
      "JAPA PASTEL",
      "#18",
      "27/10 19:42",
      SEP,
      "Maria",
      "2x Frango c/ Catupiry",
      "   + Bacon",
      "1x Calabresa",
      "Obs.: sem cebola",
      SEP,
      "Rua das Flores, 123 - Centro",
      "Entrega: R$ 5,00",
      "TOTAL: R$ 42,00",
      "Dinheiro - levar troco R$ 8,00",
    ])
  })

  test("retirada no balcão sem linha de entrega", () => {
    const t = texts(buildReceipt({ ...base, pickup: true }, "NEW"))
    expect(t).toContain("RETIRADA NO BALCÃO")
    expect(t.some((x) => x.startsWith("Entrega"))).toBe(false)
  })

  test("entrega grátis", () => {
    expect(texts(buildReceipt({ ...base, deliveryFee: 0 }, "NEW"))).toContain("Entrega: grátis")
  })

  test("formas de pagamento", () => {
    const pay = (o: Partial<ReceiptOrder>) => texts(buildReceipt({ ...base, ...o }, "NEW")).at(-1)
    expect(pay({ paymentMethod: "PIX", paid: true })).toBe("Pix - PAGO")
    expect(pay({ paymentMethod: "PIX", paid: false })).toBe("Pix")
    expect(pay({ paymentMethod: "CARTAO" })).toBe("Cartão - levar maquininha")
    expect(pay({ paymentMethod: "DINHEIRO", changeFor: null })).toBe("Dinheiro")
    expect(pay({ paymentMethod: null })).toBe("Pagamento: a combinar")
  })

  test("ALTERADO com resumo", () => {
    const lines = buildReceipt(base, "CHANGED", { changeSummary: "+1 Calabresa, Endereço alterado" })
    expect(texts(lines).slice(0, 3)).toEqual([
      "ALTERADO",
      "JOGUE FORA O CUPOM ANTERIOR",
      "Mudou: +1 Calabresa, Endereço alterado",
    ])
    expect(lines[0].size).toBe("big")
  })

  test("ALTERADO sem resumo", () => {
    const t = texts(buildReceipt(base, "CHANGED", { changeSummary: null }))
    expect(t.some((x) => x.startsWith("Mudou:"))).toBe(false)
  })

  test("2a VIA", () => {
    const lines = buildReceipt(base, "COPY")
    expect(lines[0].text).toBe("2a VIA")
    expect(lines[0].size).toBe("big")
  })

  test("CANCELADO", () => {
    const t = texts(buildReceipt(base, "CANCELED"))
    expect(t).toContain("CANCELADO")
    expect(t).toContain("#18")
    expect(t).toContain("Tire o cupom deste pedido da mesa.")
    expect(t.some((x) => x.includes("Calabresa"))).toBe(false)
  })

  test("emoji e endereço de 70 caracteres cabem em 32 colunas", () => {
    const order = { ...base, note: "sem cebola 😀 por favor", address: "A".repeat(10) + " " + "Rua Comprida ".repeat(5) }
    expect(order.address.length).toBeGreaterThanOrEqual(70)
    const lines = buildReceipt(order, "NEW")
    const bytes = renderEscPos(lines)
    const lens = physicalLineLengths(bytes)
    expect(lens.length).toBeGreaterThan(lines.length)
    expect(Math.max(...lens)).toBeLessThanOrEqual(32)
    expect(lens.filter((n) => n === 32).length).toBeGreaterThan(0)
  })
})

describe("buildTestReceipt", () => {
  test("régua de 32 e valor em reais", () => {
    const t = texts(buildTestReceipt(new Date("2026-10-27T22:42:00.000Z")))
    expect(t).toContain("12345678901234567890123456789012")
    expect(t).toContain("R$ 1.234,56")
    expect(t).toContain("27/10/2026 19:42")
    expect(t).toContain("Teste de impressão")
  })
})
