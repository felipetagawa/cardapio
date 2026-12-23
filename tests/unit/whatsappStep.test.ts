import { describe, expect, test } from "vitest"
import { isCourtesy, isShopConfirm, isYes, type AskKind, type ChatMessage, type Sent } from "@/lib/whatsapp/messages"
import type { ChatOrder } from "@/lib/whatsapp/order"
import { checkChat } from "@/lib/whatsapp/read"
import { decide, GIVE_UP_AFTER_MS, nextStep, QUIET_MS, REMIND_AFTER_MS, type Context } from "@/lib/whatsapp/step"
import { seedCatalogFixture } from "../fixtures/seedCatalogFixture"
import { toRaw } from "../fixtures/whatsappRun"
import type { Reading } from "../fixtures/whatsappChats"

const catalog = await seedCatalogFixture()
const ctx: Context = { catalog, lastAddress: null, hasOrderToday: false, menuUrl: "https://exemplo.test" }
const client = (text: string, at = 0): ChatMessage => ({ from: "client", text, at })
const shop = (text: string, at = 0): ChatMessage => ({ from: "shop", text, at })
const system = (sent: Sent, at = 0): ChatMessage => ({ from: "system", text: "…", at, sent })

const full: Reading = { items: [{ name: "Pizza", quantity: 2 }], address: { street: "Rua Sete de Setembro", number: "115" }, paymentMethod: "PIX" }
const read = (r: Reading) => checkChat(toRaw(r, catalog), catalog)
const first = decide([client("2 de pizza…")], read(full), ctx)
if (first.kind !== "summary") throw new Error("o pedido de base devia dar resumo")
const order: ChatOrder = first.order
const summary = (at = 0) => system({ kind: "summary", order }, at)

describe("o que é um sim", () => {
  test.each(["pode", "Pode!", "sim", "simmm", "isso", "isso mesmo", "ok", "👍", "👍🏻", "pode mandar", "sim, pode fazer", "isso, obrigado", "Pode sim por favor", "ta bom", "só isso mesmo", "blz", "certinho 👌"])("%s", (t) => {
    expect(isYes(t)).toBe(true)
  })
  test.each(["pode, e mais uma coca", "não", "nao pode", "pode?", "certo?", "sim mas sem cebola", "ok, 2 de frango", "pode ser carne", "pode por mais um", "obrigado", "", "😂", "simone"])("não é: %s", (t) => {
    expect(isYes(t)).toBe(false)
  })
  test("só agradecer não pede resposta; cumprimentar pede", () => {
    expect(["obrigado", "valeu!", "🙏", "obg 😊"].map(isCourtesy)).toEqual([true, true, true, true])
    expect(["boa noite", "oi", "obrigado, e a coca?"].map(isCourtesy)).toEqual([false, false, false])
  })
  test("o 'anotado' do Felipe", () => {
    expect(["Anotado", "fechado!", "Confirmado 👍", "pedido anotado", "anotado, obrigado"].map(isShopConfirm)).toEqual([true, true, true, true, true])
    expect(["anotado?", "anotado, mas sem cebola", "já vai", "confirmado o endereço?"].map(isShopConfirm)).toEqual([false, false, false, false])
  })
})

describe("quem confirma", () => {
  const agreed = [client("2 de pizza"), summary(1_000), client("pode", 20_000)]
  const later = 20_000 + QUIET_MS

  test("modo 'Eu ou o cliente': o sim do cliente confirma o pedido do resumo", () => {
    expect(nextStep(agreed, later, "both")).toEqual({ kind: "confirmed", by: "client", order })
  })
  test("modo 'Só eu': o sim do cliente espera o Felipe", () => {
    expect(nextStep(agreed, later, "shop")).toEqual({ kind: "clientAgreed", order })
  })
  test("sim com mais coisa junto, ou outra mensagem no meio, relê em vez de confirmar", () => {
    for (const texts of [["pode, e mais uma coca"], ["pode", "e mais uma coca"], ["mais uma coca", "pode"]]) {
      const messages = [client("2 de pizza"), summary(), ...texts.map((t) => client(t, 20_000))]
      expect(nextStep(messages, later, "both")).toEqual({ kind: "read", shopConfirmed: false })
    }
  })
  test("sim respondendo a uma pergunta não confirma nada", () => {
    const messages = [client("2 de pizza"), system({ kind: "ask", asks: ["change"] }), client("sim", 20_000)]
    expect(nextStep(messages, later, "both")).toEqual({ kind: "read", shopConfirmed: false })
  })
  test("o sim depois do lembrete ainda vale para o resumo", () => {
    const messages = [client("2 de pizza"), summary(), system({ kind: "reminder" }, 1_000), client("pode", 20_000)]
    expect(nextStep(messages, later, "both")).toMatchObject({ kind: "confirmed", by: "client" })
  })
  test("mudou depois do resumo: sai resumo novo, e o sim vale para o novo", () => {
    const messages = [client("2 de pizza"), summary(), client("pode, e mais uma coca 2l", 20_000)]
    const step = decide(messages, read({ ...full, items: [...full.items!, { name: "Coca-Cola 2 L", heard: "uma coca 2l" }] }), ctx)
    expect(step).toMatchObject({ kind: "summary", order: { total: 49 } })
  })
  test("respondeu ao resumo sem mudar nada e sem dizer sim: chama o Felipe", () => {
    expect(decide([client("2 de pizza"), summary(), client("hmm")], read(full), ctx)).toMatchObject({ kind: "handoff" })
  })

  test("o 'anotado' do Felipe confirma nos dois modos, na hora", () => {
    for (const mode of ["shop", "both"] as const) {
      expect(nextStep([client("2 de pizza"), summary(), shop("anotado", 2_000)], 2_000, mode)).toEqual({ kind: "confirmed", by: "shop", order })
      expect(nextStep([...agreed, shop("anotado", 21_000)], 21_000, mode)).toEqual({ kind: "confirmed", by: "shop", order })
    }
  })
  test("'anotado' depois de uma mensagem nova relê antes: o resumo ficou velho", () => {
    const messages = [client("2 de pizza"), summary(), client("mais uma coca", 1_000), shop("anotado", 2_000)]
    expect(nextStep(messages, 2_000, "both")).toEqual({ kind: "read", shopConfirmed: true })
  })
  test("'anotado' sem pagamento sai a combinar; sem endereço não sai", () => {
    const messages = [client("2 de pizza…"), shop("anotado")]
    expect(decide(messages, read({ ...full, paymentMethod: undefined }), ctx, true)).toMatchObject({ kind: "confirmed", by: "shop", order: { paymentMethod: null } })
    expect(decide(messages, read({ ...full, address: undefined }), ctx, true)).toMatchObject({ kind: "handoff", reason: expect.stringMatching(/falta: .*endereço/) })
  })
  test("'confirmado' depois do comprovante vale e sai pago; depois de um cancelamento não", () => {
    const messages = [client("2 de pizza…"), client("já fiz o pix"), shop("confirmado")]
    expect(decide(messages, read({ ...full, paid: true, intent: "COMPROVANTE" }), ctx, true)).toMatchObject({ kind: "confirmed", order: { paid: true } })
    expect(decide(messages, read({ ...full, intent: "CANCELAR" }), ctx, true)).toMatchObject({ kind: "handoff" })
  })
})

describe("tempo", () => {
  test("espera quem escreve picado", () => {
    expect(nextStep([client("oi", 0), client("2 de pizza", 8_000)], 13_000, "both")).toEqual({ kind: "wait", until: 8_000 + QUIET_MS })
    expect(nextStep([client("oi", 0), client("2 de pizza", 8_000)], 8_000 + QUIET_MS, "both")).toEqual({ kind: "read", shopConfirmed: false })
  })
  test("sem resposta: um lembrete em 5 minutos e, 10 depois, chama o Felipe", () => {
    const asked = [client("2 de pizza"), system({ kind: "ask", asks: ["address"] }, 1_000)]
    const remindAt = 1_000 + REMIND_AFTER_MS
    expect(nextStep(asked, remindAt - 1, "both")).toEqual({ kind: "wait", until: remindAt })
    expect(nextStep(asked, remindAt, "both")).toMatchObject({ kind: "remind" })
    const reminded = [...asked, system({ kind: "reminder" }, remindAt)]
    expect(nextStep(reminded, remindAt + GIVE_UP_AFTER_MS - 1, "both")).toMatchObject({ kind: "wait" })
    expect(nextStep(reminded, remindAt + GIVE_UP_AFTER_MS, "both")).toMatchObject({ kind: "handoff" })
  })
  test("resumo sem resposta nunca se confirma sozinho", () => {
    for (const minutes of [1, 5, 15, 600]) expect(nextStep([client("2 de pizza"), summary()], minutes * 60_000, "both").kind).not.toBe("confirmed")
  })
  test("quem só perguntou o preço não recebe lembrete", () => {
    expect(nextStep([client("quanto é?"), system({ kind: "answer" })], 60 * 60_000, "both")).toEqual({ kind: "idle" })
  })
})

describe("quando o Felipe entra", () => {
  test("escreveu qualquer outra coisa: o sistema para neste pedido", () => {
    expect(nextStep([client("2 de pizza"), shop("oi, já vejo"), client("ta", 1_000)], 60_000, "both")).toEqual({ kind: "paused" })
  })
  test("áudio e foto vão para ele, mesmo com 'anotado'", () => {
    const audio: ChatMessage = { from: "client", text: "", at: 0, media: true }
    expect(nextStep([audio], 60_000, "both")).toMatchObject({ kind: "handoff" })
    expect(nextStep([client("2 de pizza"), audio, shop("anotado")], 60_000, "both")).toMatchObject({ kind: "handoff" })
  })
  test("'obrigado' sem pedido em aberto não gera resposta", () => {
    expect(nextStep([client("obrigado!")], 60_000, "both")).toEqual({ kind: "idle" })
  })
  test("já tem pedido de hoje", () => {
    expect(decide([client("mais uma coca")], read(full), { ...ctx, hasOrderToday: true })).toMatchObject({ kind: "handoff" })
  })
})

test("especial sem sabor: se a IA escolheu um, o sistema pergunta mesmo assim", () => {
  const chosen = (heard: string, asked: AskKind[] = []) => {
    const raw = toRaw({ ...full, items: [{ name: "Especial Carne moída", heard }] }, catalog)
    const step = decide([client(heard)], checkChat(raw, catalog, { asked }), ctx)
    return step.kind === "ask" ? step.asks : step.kind
  }
  expect(["um especial", "2 especiais", "especial da casa"].map((h) => chosen(h))).toEqual([["flavor"], ["flavor"], ["flavor"]])
  expect(["especial de carne", "1 especial carne moida", "especial d carni"].map((h) => chosen(h))).toEqual(["summary", "summary", "summary"])
  // Depois de perguntar, a resposta ("de carne") vem solta.
  expect(chosen("um especial", ["flavor"])).toBe("summary")
})

test("parte dos pastéis diferente: a conta é do sistema", () => {
  const items = (item: NonNullable<Reading["items"]>[number]) => read({ ...full, items: [item] }).order.items.map((i) => [i.quantity, i.extraIds.length, i.removals])
  const one = { quantity: 1, removals: ["Cebola"] }
  expect(items({ name: "Samurai", quantity: 3, exceptions: [one] })).toEqual([[2, 0, []], [1, 0, ["Cebola"]]])
  // A exceção herda o que vale para todos, sem contar o mesmo acréscimo duas vezes.
  expect(items({ name: "Samurai", quantity: 2, removals: ["Tomate"], extras: ["Bacon"], exceptions: [{ ...one, extras: ["Bacon"] }] })).toEqual([[1, 1, ["Tomate"]], [1, 1, ["Tomate", "Cebola"]]])
  // Todos diferentes: não sobra linha vazia.
  expect(items({ name: "Samurai", quantity: 1, exceptions: [one] })).toEqual([[1, 0, ["Cebola"]]])
  // Mais exceções que pastéis: não vira pedido.
  const wrong = read({ ...full, items: [{ name: "Samurai", quantity: 1, exceptions: [one, one] }] })
  expect(decide([client("…")], wrong, ctx)).toMatchObject({ kind: "handoff" })
})

test("leitura quebrada ou incompleta nunca vira pedido", () => {
  expect(() => checkChat("oi", catalog)).toThrow()
  expect(checkChat({}, catalog).intent).toBe("OUTRO")
  expect(decide([client("?")], checkChat({}, catalog), ctx)).toMatchObject({ kind: "handoff" })
  // id inventado pela IA não entra: vira "não temos".
  const raw = { ...(toRaw(full, catalog) as object), items: [{ productId: 9999, quantity: 1, extraIds: [], removals: [], heard: "pastel de lagosta" }] }
  expect(decide([client("lagosta")], checkChat(raw, catalog), ctx)).toMatchObject({ kind: "ask", asks: ["unknown"] })
})
