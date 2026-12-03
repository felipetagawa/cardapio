import { expect, test } from "vitest"
import { normalizePhoneBR, onTheWayMessage, shopOrderMessage, waLink } from "@/lib/domain/whatsapp"

test.each([
  ["(17) 99749-6112", "5517997496112"],
  ["99749-6112", "5517997496112"],
  ["+55 17 99749-6112", "5517997496112"],
  ["123", null],
])("telefone %s → %s", (raw, out) => expect(normalizePhoneBR(raw)).toBe(out))

test("waLink com quebra de linha de verdade", () => expect(waLink("5517997496112", "Oi\nTudo")).toBe("https://wa.me/5517997496112?text=Oi%0ATudo"))
test("waLink sem telefone abre a escolha de conversa", () => expect(waLink(null, "Oi")).toBe("https://wa.me/?text=Oi"))

test("mensagem a caminho", () => {
  expect(onTheWayMessage({ number: 18, customerName: "Ana" })).toBe("Olá, Ana! Seu pedido #18 da Japa Pastel saiu para entrega. 🛵")
  expect(onTheWayMessage({ number: 18, customerName: null })).toBe("Olá! Seu pedido #18 da Japa Pastel saiu para entrega. 🛵")
})

test("mensagem do pedido pelo link", () => {
  expect(shopOrderMessage({
    number: 23, pickup: false, customerName: "Ana", address: "Rua A, 10", neighborhood: "Centro",
    paymentMethod: "DINHEIRO", changeFor: 50, deliveryFee: 5, total: 26, note: "sem cebola",
    items: [{ name: "Frango c/ Catupiry", quantity: 1, lineTotal: 21, extras: ["Bacon"] }],
  })).toBe([
    "🍴 *NOVO PEDIDO #23*",
    "",
    "* 1x Frango c/ Catupiry | R$ 21,00",
    "   + Bacon",
    "",
    "🛵 *Entrega:* R$ 5,00",
    "💰 *Total:* R$ 26,00",
    "",
    "👤 *Cliente:* Ana",
    "📍 *Endereço:* Rua A, 10 - Centro",
    "💳 *Pagamento:* Dinheiro (troco para R$ 50,00)",
    "📝 *Obs.:* sem cebola",
  ].join("\n"))
})
test("mensagem da loja traz o que o cliente pediu sem", () => {
  const msg = shopOrderMessage({ number: 3, pickup: true, customerName: null, address: null, neighborhood: null, paymentMethod: null, changeFor: null, deliveryFee: 0, total: 17, note: null,
    items: [{ name: "Pizza", quantity: 1, lineTotal: 17, extras: ["Bacon"], removals: ["Tomate"] }] })
  expect(msg).toContain("* 1x Pizza | R$ 17,00\n   sem tomate\n   + Bacon")
})
