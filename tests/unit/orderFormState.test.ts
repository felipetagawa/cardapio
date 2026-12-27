import { describe, expect, test } from "vitest"
import { formReducer, formStatus, toOrderInput, type FormState } from "@/app/admin/pedido/orderFormState"
import { fromQueueOrder, joinAddress, keepPlaceForText, lineKey, phoneDigits, shouldLookupPhone, splitAddress, placeFields } from "@/app/admin/pedido/orderFormState"
import type { QueueOrder } from "@/lib/orders/types"

const catalog = {
  products: [
    { id: 1, name: "Frango c/ Catupiry", price: 17, description: null, image: null, categorySlug: "salgados", categoryName: "Salgados", allowExtras: true, ingredients: ["Frango", "Catupiry"], gridRow: "Frango", gridCol: 3 },
    { id: 2, name: "Coca-Cola lata 350 ml", price: 6, description: null, image: null, categorySlug: "bebidas", categoryName: "Bebidas", allowExtras: false, ingredients: [], gridRow: null, gridCol: null },
  ],
  extras: [{ id: 9, name: "Bacon", price: 4, categorySlug: "salgados", showInLink: true }],
}
const empty: FormState = { lines: [], customerName: "", customerPhone: "", pickup: false, addressText: "", addressNumber: "", place: null, neighborhood: "", note: "", paymentMethod: null, split: null, changeFor: null, paid: false, chargeDelivery: false }
const run = (...actions: Parameters<typeof formReducer>[1][]) => actions.reduce(formReducer, empty)

test("dois toques na mesma casa = 2 unidades", () => {
  expect(run({ type: "bump", productId: 1, delta: 1 }, { type: "bump", productId: 1, delta: 1 }).lines).toEqual([{ key: "1:", productId: 1, quantity: 2, extraIds: [], removals: [] }])
})
test("turbinar separa uma unidade e desfazer junta de novo", () => {
  const s = run({ type: "bump", productId: 1, delta: 1 }, { type: "bump", productId: 1, delta: 1 }, { type: "toggleExtra", key: "1:", extraId: 9 })
  expect(s.lines).toEqual([{ key: "1:", productId: 1, quantity: 1, extraIds: [], removals: [] }, { key: "1:9", productId: 1, quantity: 1, extraIds: [9], removals: [] }])
  expect(formReducer(s, { type: "toggleExtra", key: "1:9", extraId: 9 }).lines).toEqual([{ key: "1:", productId: 1, quantity: 2, extraIds: [], removals: [] }])
})
test("sem endereço: guardar como rascunho", () => {
  expect(formStatus(run({ type: "bump", productId: 1, delta: 1 }), catalog, null)).toMatchObject({ missing: ["endereço"], label: "Guardar como rascunho", subtotal: 17, deliveryFee: 0, total: 17 })
})
test("completo e acima de 30: mandar pra fila, sem taxa", () => {
  const s = formReducer(run({ type: "bump", productId: 1, delta: 1 }, { type: "bump", productId: 1, delta: 1 }), { type: "set", patch: { addressText: "Rua A, 10" } })
  expect(formStatus(s, catalog, null)).toMatchObject({ missing: [], label: "Mandar pra fila", deliveryFee: 0, total: 34 })
})
test("troco", () => {
  const s = formReducer(run({ type: "bump", productId: 2, delta: 1 }), { type: "set", patch: { pickup: true, paymentMethod: "DINHEIRO", changeFor: 20 } })
  expect(formStatus(s, catalog, null).change).toBe(14)
})
test("endereço digitado sem sugestão vai sem ponto no mapa", () => {
  const s = formReducer(run({ type: "bump", productId: 1, delta: 1 }), { type: "set", patch: { addressText: "Rua A, 10" } })
  expect(toOrderInput(s)).toMatchObject({ address: "Rua A, 10", lat: null, lng: null, addressInCity: false, items: [{ productId: 1, quantity: 1, extraIds: [] }] })
})

// --- além do que o plano pediu ---

test("menos até zero tira a linha; menos numa linha que não existe não faz nada", () => {
  const s = run({ type: "bump", productId: 1, delta: 1 }, { type: "bump", productId: 1, delta: -1 }, { type: "bump", productId: 2, delta: -1 })
  expect(s.lines).toEqual([])
  const t = run({ type: "bump", productId: 1, delta: 1 }, { type: "toggleExtra", key: "1:", extraId: 9 }, { type: "lineQty", key: "1:9", delta: 1 }, { type: "lineQty", key: "1:9", delta: -1 }, { type: "lineQty", key: "1:9", delta: -1 })
  expect(t.lines).toEqual([])
})
test("bump mexe só na linha sem acréscimo", () => {
  const s = run({ type: "bump", productId: 1, delta: 1 }, { type: "toggleExtra", key: "1:", extraId: 9 }, { type: "bump", productId: 1, delta: 1 })
  expect(s.lines).toEqual([{ key: "1:9", productId: 1, quantity: 1, extraIds: [9], removals: [] }, { key: "1:", productId: 1, quantity: 1, extraIds: [], removals: [] }])
})
test("acréscimos ficam em ordem na chave", () => {
  const s = run({ type: "bump", productId: 1, delta: 1 }, { type: "toggleExtra", key: "1:", extraId: 9 }, { type: "toggleExtra", key: "1:9", extraId: 3 })
  expect(s.lines).toEqual([{ key: "1:3,9", productId: 1, quantity: 1, extraIds: [3, 9], removals: [] }])
  expect(lineKey(1, [9, 3])).toBe("1:3,9")
})
test("editando um pedido que já estava na fila: salvar", () => {
  const s = formReducer(run({ type: "bump", productId: 1, delta: 1 }), { type: "set", patch: { pickup: true } })
  expect(formStatus(s, catalog, "READY").label).toBe("Salvar")
  expect(formStatus(s, catalog, "DRAFT").label).toBe("Mandar pra fila")
  expect(formStatus(run(), catalog, "QUEUED")).toMatchObject({ missing: ["sabores", "endereço"], label: "Guardar como rascunho" })
})
test("troco só vale no dinheiro e só quando cobre o total", () => {
  const s = formReducer(run({ type: "bump", productId: 2, delta: 1 }), { type: "set", patch: { pickup: true, paymentMethod: "PIX", changeFor: 20 } })
  expect(formStatus(s, catalog, null).change).toBeNull()
  expect(toOrderInput(s).changeFor).toBeNull()
  const cash = formReducer(s, { type: "set", patch: { paymentMethod: "DINHEIRO", changeFor: 5 } })
  expect(formStatus(cash, catalog, null).change).toBeNull()
})
test("endereço escolhido na sugestão vai com o ponto e o bairro", () => {
  const place = { formattedAddress: "Rua B, 20", neighborhood: "Centro", lat: -21.05, lng: -49.68, inCity: true, route: "Rua B", streetNumber: "20" }
  const s = formReducer(run({ type: "bump", productId: 1, delta: 1 }), { type: "set", patch: { addressText: "Rua B, 20", place, customerName: " Ana ", customerPhone: "", note: "  " } })
  expect(toOrderInput(s)).toMatchObject({ address: "Rua B, 20", neighborhood: "Centro", lat: -21.05, lng: -49.68, addressInCity: true, customerName: "Ana", customerPhone: null, note: null })
})
test("retirada não manda endereço", () => {
  const s = formReducer(run({ type: "bump", productId: 1, delta: 1 }), { type: "set", patch: { pickup: true, addressText: "Rua A, 10" } })
  expect(toOrderInput(s)).toMatchObject({ pickup: true, address: null, lat: null })
})
test("usar cliente conhecido preenche endereço, ponto e nome vazio", () => {
  const s = formReducer({ ...empty, pickup: true }, { type: "useCustomer", customer: { name: "Ana", address: "Rua A, 10", neighborhood: "Vila Nova", lat: -21.05, lng: -49.68, inCity: true } })
  expect(s).toMatchObject({ customerName: "Ana", pickup: false, addressText: "Rua A", addressNumber: "10", place: { formattedAddress: "Rua A, 10", neighborhood: "Vila Nova", lat: -21.05 } })
  const named = formReducer({ ...empty, customerName: "Aninha" }, { type: "useCustomer", customer: { name: "Ana", address: "Rua A, 10", neighborhood: null, lat: null, lng: null, inCity: false } })
  expect(named).toMatchObject({ customerName: "Aninha", addressText: "Rua A", addressNumber: "10", place: null })
})
test("digitar no endereço depois da sugestão: só a rua sem número aceita o número digitado", () => {
  const street = { formattedAddress: "Rua B", neighborhood: null, lat: 1, lng: 2, inCity: true, route: "Rua B", streetNumber: null }
  expect(keepPlaceForText(street, "Rua B, 45")).toMatchObject({ formattedAddress: "Rua B, 45", lat: 1 })
  expect(keepPlaceForText(street, "Rua C, 45")).toBeNull()
  const house = { ...street, formattedAddress: "Rua B, 20", streetNumber: "20" }
  expect(keepPlaceForText(house, "Rua B, 20")).toBe(house)
  expect(keepPlaceForText(house, "Rua B, 21")).toBeNull()
  expect(keepPlaceForText(null, "Rua B")).toBeNull()
})
test("editar: pedido do servidor vira formulário e volta igual", () => {
  const order = {
    id: 7, number: 23, stage: "OUT", source: "WEB", createdAt: "2026-11-29T22:00:00.000Z",
    customerName: "Ana", customerPhone: "5517999990000", pickup: false, address: "Rua A, 10", neighborhood: "Centro",
    lat: -21.05, lng: -49.68, addressNeedsCheck: false, note: "sem cebola", paymentMethod: "DINHEIRO", changeFor: 50, paid: false,
    subtotal: 38, deliveryFee: 0, total: 38, pinned: false, printed: false, altered: false, everChanged: false, lastChange: null,
    items: [
      { productId: 1, name: "Frango c/ Catupiry", quantity: 1, extraIds: [9], extras: ["Bacon"], extraPrices: [5], removals: [], fryable: true, lineTotal: 21 },
      { productId: 1, name: "Frango c/ Catupiry", quantity: 1, extraIds: [], extras: [], extraPrices: [], removals: [], fryable: true, lineTotal: 17 },
      { productId: 1, name: "Frango c/ Catupiry", quantity: 1, extraIds: [], extras: [], extraPrices: [], removals: [], fryable: true, lineTotal: 17 },
    ],
  } as unknown as QueueOrder
  const s = fromQueueOrder(order)
  expect(s.lines).toEqual([{ key: "1:9", productId: 1, quantity: 1, extraIds: [9], removals: [] }, { key: "1:", productId: 1, quantity: 2, extraIds: [], removals: [] }])
  expect(s).toMatchObject({ customerPhone: "17999990000", addressText: "Rua A", addressNumber: "10", place: { inCity: true, lat: -21.05, neighborhood: "Centro" } })
  expect(toOrderInput(s)).toMatchObject({ customerName: "Ana", address: "Rua A, 10", neighborhood: "Centro", lat: -21.05, addressInCity: true, note: "sem cebola", paymentMethod: "DINHEIRO", changeFor: 50 })
  // Editar outra coisa não pode apagar a segunda forma de pagamento.
  const split = { method: "PIX" as const, amount: 20 }
  expect(toOrderInput(fromQueueOrder({ ...order, split }))).toMatchObject({ paymentMethod: "DINHEIRO", split, changeFor: 50 })
  expect(fromQueueOrder({ ...order, lat: null, lng: null, addressNeedsCheck: true }).place).toBeNull()
})

test("procura o cliente quando o telefone tem DDD e número, ou é celular de 9 dígitos (DDD 17)", () => {
  expect(shouldLookupPhone(phoneDigits("(17) 9888"))).toBe(false)
  expect(shouldLookupPhone(phoneDigits("98888-7777"))).toBe(true)
  expect(shouldLookupPhone(phoneDigits("3242-1234"))).toBe(false)
  expect(shouldLookupPhone(phoneDigits("8888-77777"))).toBe(false)
  expect(shouldLookupPhone(phoneDigits("(17) 3242-1234"))).toBe(true)
  expect(shouldLookupPhone(phoneDigits("(17) 98888-7777"))).toBe(true)
  expect(shouldLookupPhone(phoneDigits("+55 17 98888-7777"))).toBe(true)
  expect(shouldLookupPhone("")).toBe(false)
  expect(phoneDigits("(17) 98888-7777")).toBe("17988887777")
})

test("pedido do link sem ponto no mapa guarda o bairro ao ser editado", () => {
  const order = {
    id: 8, number: 4, businessDay: "2026-11-29", stage: "QUEUED", source: "WEB", createdAt: "2026-11-29T22:00:00.000Z",
    customerName: "Bia", customerPhone: null, pickup: false, address: "Rua das Flores, 5", neighborhood: "Centro",
    lat: null, lng: null, addressNeedsCheck: true, note: null, paymentMethod: "PIX", split: null, changeFor: null, paid: false,
    subtotal: 17, deliveryFee: 5, total: 22, pinned: false, printed: false, print: null, altered: false, everChanged: false, lastChange: null,
    items: [{ productId: 1, name: "Frango c/ Catupiry", quantity: 1, extraIds: [], extras: [], extraPrices: [], removals: [], fryable: true, lineTotal: 17 }],
  } as QueueOrder
  const s = fromQueueOrder(order)
  expect(s).toMatchObject({ place: null, neighborhood: "Centro" })
  expect(toOrderInput(s)).toMatchObject({ address: "Rua das Flores, 5", neighborhood: "Centro", lat: null })
  // Bairro só com espaços vira null.
  expect(toOrderInput({ ...s, neighborhood: "  " }).neighborhood).toBeNull()
})
test("usar cliente conhecido guarda o bairro e mantém 'confirmar endereço' se era o caso", () => {
  const far = formReducer(empty, { type: "useCustomer", customer: { name: null, address: "Sítio Boa Vista", neighborhood: "Zona rural", lat: -21.2, lng: -49.9, inCity: false } })
  expect(far).toMatchObject({ neighborhood: "Zona rural", place: { inCity: false } })
  expect(toOrderInput(far)).toMatchObject({ addressInCity: false, neighborhood: "Zona rural" })
  const noPoint = formReducer(empty, { type: "useCustomer", customer: { name: null, address: "Rua A, 10", neighborhood: "Centro", lat: null, lng: null, inCity: false } })
  expect(toOrderInput(noPoint)).toMatchObject({ lat: null, neighborhood: "Centro" })
})

test("tirar ingrediente separa um pastel e volta a juntar", () => {
  const two = run({ type: "bump", productId: 1, delta: 1 }, { type: "bump", productId: 1, delta: 1 })
  const s = formReducer(two, { type: "setRemovals", key: "1:", removals: ["Tomate"] })
  expect(s.lines).toEqual([
    { key: "1:", productId: 1, quantity: 1, extraIds: [], removals: [] },
    { key: "1::tomate", productId: 1, quantity: 1, extraIds: [], removals: ["Tomate"] },
  ])
  expect(formReducer(s, { type: "setRemovals", key: "1::tomate", removals: [] }).lines).toEqual([
    { key: "1:", productId: 1, quantity: 2, extraIds: [], removals: [] },
  ])
  // Turbinar um pastel "sem tomate" mantém o "sem tomate".
  const turbo = formReducer(s, { type: "toggleExtra", key: "1::tomate", extraId: 9 })
  expect(turbo.lines.at(-1)).toEqual({ key: "1:9:tomate", productId: 1, quantity: 1, extraIds: [9], removals: ["Tomate"] })
  expect(toOrderInput(turbo).items.at(-1)).toEqual({ productId: 1, quantity: 1, extraIds: [9], removals: ["Tomate"] })
})

test("pedido por voz: addLine soma numa linha igual e cria a diferente", () => {
  const typed = run({ type: "bump", productId: 1, delta: 1 })
  const s = [
    { type: "addLine" as const, productId: 1, quantity: 2, extraIds: [], removals: [] },
    { type: "addLine" as const, productId: 1, quantity: 1, extraIds: [], removals: ["tomate"] },
  ].reduce(formReducer, typed)
  expect(s.lines).toEqual([
    { key: "1:", productId: 1, quantity: 3, extraIds: [], removals: [] },
    { key: "1::tomate", productId: 1, quantity: 1, extraIds: [], removals: ["tomate"] },
  ])
})

test("taxa de entrega: desligada por padrão, liga no botão, some na retirada e vai para o servidor", () => {
  const s = run({ type: "bump", productId: 1, delta: 1 })
  expect(formStatus(s, catalog, null)).toMatchObject({ subtotal: 17, deliveryFee: 0, total: 17 })
  const on = formReducer(s, { type: "set", patch: { chargeDelivery: true } })
  expect(formStatus(on, catalog, null)).toMatchObject({ deliveryFee: 5, total: 22 })
  expect(toOrderInput(on).chargeDelivery).toBe(true)
  expect(formStatus({ ...on, pickup: true }, catalog, null)).toMatchObject({ deliveryFee: 0, total: 17 })
  expect(toOrderInput(s).chargeDelivery).toBe(false)
})
test("editar: o botão da taxa começa como o pedido estava (link com taxa = ligado)", () => {
  const base = { id: 9, number: 5, stage: "QUEUED", source: "WEB", createdAt: "2026-11-29T22:00:00.000Z", customerName: "Bia", customerPhone: null, pickup: false, address: "Rua A, 1", neighborhood: null, lat: null, lng: null, addressNeedsCheck: true, note: null, paymentMethod: "PIX", split: null, changeFor: null, paid: false, subtotal: 17, total: 22, pinned: false, printed: false, altered: false, everChanged: false, lastChange: null, items: [{ productId: 1, name: "Frango c/ Catupiry", quantity: 1, extraIds: [], extras: [], extraPrices: [], removals: [], fryable: true, lineTotal: 17 }] }
  const withFee = fromQueueOrder({ ...base, deliveryFee: 5 } as unknown as QueueOrder)
  expect(withFee.chargeDelivery).toBe(true)
  expect(formStatus(withFee, catalog, null).total).toBe(22)
  expect(fromQueueOrder({ ...base, deliveryFee: 0, total: 17 } as unknown as QueueOrder).chargeDelivery).toBe(false)
})

describe("número da casa em campo separado", () => {
  test("separa pelo último ', número'", () => {
    expect(splitAddress("Rua Sete de Setembro, 450")).toEqual({ street: "Rua Sete de Setembro", number: "450" })
    expect(splitAddress("Rua 21 de Abril, 30")).toEqual({ street: "Rua 21 de Abril", number: "30" })
    expect(splitAddress("Rua 21 de Abril")).toEqual({ street: "Rua 21 de Abril", number: "" })
    expect(splitAddress("Rua A, 115A")).toEqual({ street: "Rua A", number: "115A" })
    expect(splitAddress("Rua A, s/n")).toEqual({ street: "Rua A", number: "s/n" })
    expect(splitAddress("Rua A, 10, fundos")).toEqual({ street: "Rua A, 10, fundos", number: "" })
    expect(splitAddress("Rua A 115")).toEqual({ street: "Rua A 115", number: "" })
    expect(splitAddress("  ")).toEqual({ street: "", number: "" })
  })
  test("junta como hoje: 'Rua X, 115'", () => {
    expect(joinAddress("Rua X", "115")).toBe("Rua X, 115")
    expect(joinAddress(" Rua X ", " ")).toBe("Rua X")
    expect(joinAddress("", "115")).toBe("")
    expect(joinAddress(splitAddress("Rua X, 7").street, splitAddress("Rua X, 7").number)).toBe("Rua X, 7")
  })
  test("ao salvar, rua e número vão juntos no mesmo campo de hoje", () => {
    const s = formReducer(run({ type: "bump", productId: 1, delta: 1 }), { type: "set", patch: { addressText: "Rua A", addressNumber: "10" } })
    expect(toOrderInput(s).address).toBe("Rua A, 10")
    expect(toOrderInput({ ...s, addressNumber: "" }).address).toBe("Rua A")
    expect(formStatus({ ...s, addressNumber: "" }, catalog, null).missing).toEqual([])
    expect(formStatus({ ...s, addressText: "" }, catalog, null).missing).toEqual(["endereço"])
  })
  test("sugestão do Google: rua no Endereço, número no Nº; só a rua mantém o número digitado", () => {
    const house = { formattedAddress: "R. Bahia, 88 - Centro, José Bonifácio - SP", neighborhood: "Centro", lat: 1, lng: 2, inCity: true, route: "Rua Bahia", streetNumber: "88" }
    expect(placeFields(house, "")).toMatchObject({ addressText: "Rua Bahia", addressNumber: "88", place: { formattedAddress: "Rua Bahia, 88", lat: 1 } })
    const street = { ...house, streetNumber: null }
    expect(placeFields(street, "12")).toMatchObject({ addressText: "Rua Bahia", addressNumber: "12", place: { formattedAddress: "Rua Bahia, 12" } })
    const rural = { ...house, route: null, streetNumber: null, formattedAddress: "Sítio Boa Vista" }
    expect(placeFields(rural, "")).toMatchObject({ addressText: "Sítio Boa Vista", addressNumber: "" })
  })
  test("sugestão só da rua aceita o número digitado depois (ponto do mapa fica)", () => {
    const street = { formattedAddress: "Rua B", neighborhood: "Centro", lat: 1, lng: 2, inCity: true, route: "Rua B", streetNumber: null }
    expect(keepPlaceForText(street, joinAddress("Rua B", "20"))).toMatchObject({ formattedAddress: "Rua B, 20", lat: 1 })
  })
})

test("changeExtra: o mesmo acréscimo repete e o − tira um", () => {
  let s = run({ type: "bump", productId: 1, delta: 1 })
  s = formReducer(s, { type: "changeExtra", key: "1:", extraId: 9, delta: 1 })
  s = formReducer(s, { type: "changeExtra", key: "1:9", extraId: 9, delta: 1 })
  expect(s.lines).toEqual([{ key: "1:9,9", productId: 1, quantity: 1, extraIds: [9, 9], removals: [] }])
  s = formReducer(s, { type: "changeExtra", key: "1:9,9", extraId: 9, delta: 1 })
  s = formReducer(s, { type: "changeExtra", key: "1:9,9,9", extraId: 9, delta: 1 })
  expect(s.lines[0].extraIds).toEqual([9, 9, 9])
  s = formReducer(s, { type: "changeExtra", key: "1:9,9,9", extraId: 9, delta: -1 })
  expect(s.lines[0].extraIds).toEqual([9, 9])
  expect(formStatus(s, catalog, null).subtotal).toBe(17 + 4 + 4)
})
