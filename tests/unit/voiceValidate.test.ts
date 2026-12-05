import { describe, expect, test } from "vitest"
import { closestProducts } from "@/lib/voice/fuzzy"
import { buildVoicePrompt } from "@/lib/voice/prompt"
import { itemOnly, parseModelJson, validateVoiceOrder, VoiceOutputError } from "@/lib/voice/validate"
import { voiceCatalog as catalog } from "../fixtures/voiceCatalog"

const base = {
  transcript: "duas pizza sem tomate, uma coca dois litros, entrega na rua sete de setembro 450, dinheiro, troco pra cem",
  items: [
    { productId: 22, quantity: 2, extraIds: [], removals: ["Tomate"], heard: "duas pizza sem tomate" },
    { productId: 45, quantity: 1, extraIds: [], removals: [], heard: "uma coca dois litros" },
  ],
  unknown: [],
  pickup: false,
  address: { street: "Rua Sete de Setembro", number: "450" },
  paymentMethod: "DINHEIRO",
  changeFor: 100,
  paid: false,
}
const run = (over: Record<string, unknown> = {}) => validateVoiceOrder({ ...base, ...over }, catalog)
const kinds = (r: ReturnType<typeof run>) => r.problems.map((p) => p.kind)

describe("validateVoiceOrder", () => {
  test("pedido normal de entrega com troco", () => {
    const r = run()
    expect(r.items).toEqual([
      { productId: 22, name: "Pizza", quantity: 2, extraIds: [], removals: ["Tomate"], heard: "duas pizza sem tomate" },
      { productId: 45, name: "Coca-Cola 2 L", quantity: 1, extraIds: [], removals: [], heard: "uma coca dois litros" },
    ])
    expect(r).toMatchObject({ pickup: false, address: { street: "Rua Sete de Setembro", number: "450", neighborhood: "", reference: "" }, paymentMethod: "DINHEIRO", changeFor: 100, paid: false })
    expect(r.problems).toEqual([])
  })

  test("sabor que não existe vai para 'não temos' com sugestões, e não entra", () => {
    const r = run({ unknown: [{ heard: "pastel de camarão", quantity: 2, reason: "não está no cardápio" }] })
    const problem = r.problems.find((p) => p.kind === "unknownItem")
    expect(problem).toMatchObject({ heard: "pastel de camarão", quantity: 2 })
    expect(problem && "suggestions" in problem && problem.suggestions).toHaveLength(3)
    expect(r.items.map((i) => i.productId)).toEqual([22, 45])
  })

  test("id inventado pelo modelo também vira 'não temos'", () => {
    const r = run({ items: [{ productId: 999, quantity: 1, extraIds: [], removals: [], heard: "pastel de calabreza" }] })
    expect(r.items).toEqual([])
    expect(r.problems[0]).toMatchObject({ kind: "unknownItem", heard: "pastel de calabreza" })
    expect(r.problems[0].kind === "unknownItem" && r.problems[0].suggestions[0].name).toBe("Calabresa")
  })

  test("acréscimo que não existe ou em bebida vira aviso; o item entra sem ele", () => {
    const r = run({
      items: [
        { productId: 22, quantity: 1, extraIds: [4, 77], removals: [], heard: "pizza com bacon e camarão" },
        { productId: 45, quantity: 1, extraIds: [5], removals: ["gelo"], heard: "coca com ovo" },
      ],
    })
    expect(r.items.map((i) => [i.productId, i.extraIds, i.removals])).toEqual([[22, [4], []], [45, [], []]])
    expect(r.problems.filter((p) => p.kind === "unknownExtra")).toEqual([
      { kind: "unknownExtra", heard: "77", productName: "Pizza" },
      { kind: "unknownExtra", heard: "Ovo", productName: "Coca-Cola 2 L" },
    ])
  })

  test("quantidade 0, 100 ou em texto não entra", () => {
    const r = run({
      items: [
        { productId: 22, quantity: 0, extraIds: [], removals: [], heard: "zero pizza" },
        { productId: 13, quantity: 100, extraIds: [], removals: [], heard: "cem calabresa" },
        { productId: 9, quantity: "2", extraIds: [], removals: [], heard: "frango" },
      ],
    })
    expect(r.items).toEqual([])
    expect(r.problems.filter((p) => p.kind === "badQuantity").map((p) => p.kind === "badQuantity" && p.quantity)).toEqual([0, 100, 0])
    expect(kinds(r)).not.toContain("noItems")
  })

  test("'sem cebola' fora da lista de ingredientes fica", () => {
    const r = run({ items: [{ productId: 30, quantity: 1, extraIds: [], removals: ["cebola", "Tomate"], heard: "especial pizza sem cebola e sem tomate" }] })
    expect(r.items[0].removals).toEqual(["cebola", "Tomate"])
  })

  test("entrega sem endereço e endereço sem número", () => {
    expect(kinds(run({ address: undefined }))).toContain("noAddress")
    expect(kinds(run({ address: { street: "Rua dos Unicórnios" } }))).toEqual(["noNumber"])
  })

  test("retirada com endereço junto: vale a retirada, sem aviso de endereço", () => {
    const r = run({ pickup: true, address: { street: "Rua X" }, paymentMethod: "PIX", paid: true, changeFor: undefined })
    expect(r).toMatchObject({ pickup: true, address: null, paymentMethod: "PIX", paid: true })
    expect(r.problems).toEqual([])
  })

  test("sem pagamento; troco menor que o total ou com pix é descartado", () => {
    expect(kinds(run({ paymentMethod: "NENHUM", changeFor: undefined }))).toEqual(["noPayment"])
    const low = run({ changeFor: 20 })
    expect([low.changeFor, kinds(low)]).toEqual([null, ["badChange"]])
    const pix = run({ paymentMethod: "PIX", changeFor: 100 })
    expect([pix.changeFor, kinds(pix)]).toEqual([null, ["badChange"]])
    expect(run({ paymentMethod: "CARTAO", paid: true, changeFor: undefined }).paid).toBe(false)
  })

  test("telefone e nome", () => {
    expect(run({ phone: "17 99999 0000", customerName: " Ana " })).toMatchObject({ phone: "17999990000", customerName: "Ana" })
    expect(kinds(run({ phone: "123" }))).toContain("badPhone")
  })

  test("nada ouvido", () => {
    const r = validateVoiceOrder({ transcript: "", items: [], unknown: [], pickup: false, paymentMethod: "NENHUM", paid: false }, catalog)
    expect(kinds(r)).toEqual(["noItems", "noAddress", "noPayment"])
  })

  test("resposta quebrada", () => {
    expect(() => parseModelJson("{oi")).toThrow(VoiceOutputError)
    expect(() => parseModelJson(undefined)).toThrow(VoiceOutputError)
    expect(() => validateVoiceOrder([1, 2], catalog)).toThrow(VoiceOutputError)
    expect(parseModelJson('{"a":1}')).toEqual({ a: 1 })
  })
})

describe("parecença e instrução", () => {
  test("calabreza → Calabresa; 'frango com catupiry' → Frango c/ Catupiry", () => {
    expect(closestProducts("calabreza", catalog.products)[0].name).toBe("Calabresa")
    expect(closestProducts("pastel de frango com catupiry", catalog.products)[0].name).toBe("Frango c/ Catupiry")
  })
  test("a instrução leva o cardápio com ids, ingredientes e acréscimos", () => {
    const prompt = buildVoicePrompt(catalog)
    const menu = JSON.parse(prompt.slice(prompt.indexOf("CARDAPIO = ") + 11))
    expect(menu.produtos.find((p: { id: number }) => p.id === 30)).toMatchObject({ nome: "Especial Pizza", ingredientes: ["Presunto", "Mussarela", "Tomate", "Orégano"] })
    expect(menu.acrescimos).toHaveLength(4)
  })
})

describe("itemOnly (Falar o sabor)", () => {
  test("deixa só os itens e o que não temos; endereço, pagamento e nome saem", () => {
    const r = itemOnly(
      validateVoiceOrder(
        {
          transcript: "calabresa",
          items: [{ productId: 22, quantity: 1, extraIds: [], removals: [], heard: "calabresa" }],
          unknown: [{ heard: "camarão", quantity: 1, reason: "não existe" }],
          pickup: false,
          paymentMethod: "NENHUM",
          paid: false,
          customerName: "Maria",
          note: "x",
        },
        catalog
      )
    )
    expect(r.items).toHaveLength(1)
    expect(r.problems.map((p) => p.kind)).toEqual(["unknownItem"])
    expect(r).toMatchObject({ customerName: null, phone: null, address: null, paymentMethod: null, note: null, pickup: false, transcript: "calabresa" })
  })
})

describe("rua conferida com a lista da cidade", () => {
  test("caso real: mantém o ouvido e oferece Marchese Celeste Manfre", () => {
    const r = run({ address: { street: "Rua Marquês de Celeste Manfredi", number: "115" } })
    expect(r.address).toMatchObject({ street: "Rua Marquês de Celeste Manfredi", heardStreet: "Rua Marquês de Celeste Manfredi", number: "115", streetCheck: "weak", streetOptions: ["Rua Marchese Celeste Manfre"] })
  })
  test("rua corrigida sozinha, com o que foi ouvido junto", () => {
    const r = run({ address: { street: "Rua Marchese Celeste Manfredi", number: "115" } })
    expect(r.address).toMatchObject({ street: "Rua Marchese Celeste Manfre", heardStreet: "Rua Marchese Celeste Manfredi", streetCheck: "fixed", streetOptions: [] })
  })
  test("rua certa fica, só com a grafia da lista", () => {
    expect(run({ address: { street: "rua sete de setembro", number: "450" } }).address).toMatchObject({ street: "Rua Sete de Setembro", streetCheck: "ok" })
  })
  test("fraco: mantém o ouvido e manda as opções", () => {
    const a = run({ address: { street: "Rua Mário Pereira", number: "9" } }).address
    expect(a).toMatchObject({ street: "Rua Mário Pereira", streetCheck: "weak" })
    expect(a?.streetOptions).toEqual(expect.arrayContaining(["Rua Mário Pereira Mota", "Rua Mário Batista Pereira"]))
  })
  test("nenhuma: mantém o ouvido", () => {
    expect(run({ address: { street: "Rua dos Unicórnios", number: "1" } }).address).toMatchObject({ street: "Rua dos Unicórnios", streetCheck: "none", streetOptions: [] })
  })
})

describe("acréscimos (turbo)", () => {
  test("carne + carne + azeitona: repetido conta cada vez", () => {
    const r = run({ items: [{ productId: 22, quantity: 1, extraIds: [7, 7, 4], removals: [], heard: "pizza turbo carne carne bacon" }] })
    expect(r.items[0].extraIds).toEqual([7, 7, 4])
  })
  test("canela só vai em doce; em salgado vira aviso", () => {
    const doce = run({ items: [{ productId: 36, quantity: 1, extraIds: [8], removals: [], heard: "bis branco com canela" }] })
    expect(doce.items[0].extraIds).toEqual([8])
    const salgado = run({ items: [{ productId: 22, quantity: 1, extraIds: [8], removals: [], heard: "pizza com canela" }] })
    expect(salgado.items[0].extraIds).toEqual([])
    expect(salgado.problems.some((p) => p.kind === "unknownExtra")).toBe(true)
  })
  test("o prompt diz em que categoria cada acréscimo vale e fala de turbo", () => {
    const prompt = buildVoicePrompt(catalog, "print")
    expect(prompt).toContain('"nome":"Canela","preco":1,"vale":["doce"]')
    expect(prompt).toContain("turbo")
  })
})
