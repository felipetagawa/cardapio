import { describe, expect, test } from "vitest"
import { sameContent } from "@/lib/orders/twin"
import { decideSnap } from "@/lib/shortcut/decide"
import { holdNotice, launchNotice, NOTICE, repeatedNotice, reviewNotice, takenNotice } from "@/lib/shortcut/notice"
import { buildOrder, type ChatOrder } from "@/lib/whatsapp/order"
import { checkChat } from "@/lib/whatsapp/read"
import { blockers, blockingAsks } from "@/lib/whatsapp/step"
import { seedCatalogFixture } from "../fixtures/seedCatalogFixture"
import type { Reading } from "../fixtures/whatsappChats"
import { toRaw } from "../fixtures/whatsappRun"

const catalog = await seedCatalogFixture()
const address = { street: "Rua Sete de Setembro", number: "115" }
const full: Reading = { items: [{ name: "Pizza", quantity: 2 }], address, paymentMethod: "PIX" }
const read = (r: Reading) => checkChat(toRaw(r, catalog), catalog)
const seen = (r: Reading, over: { unread?: "NENHUM" | "AUDIO" | "FOTO" | null; cutStart?: boolean } = {}) =>
  decideSnap({ chat: read(r), unread: "NENHUM", cutStart: false, ...over }, catalog)
const decide = (r: Reading) => seen(r)
const missingOf = (r: Reading) => {
  const d = decide(r)
  return d.kind === "hold" ? d.missing : d.kind
}
const orderOf = (r: Reading): ChatOrder => buildOrder(read(r), catalog, null)

describe("o que fazer com o print", () => {
  test("pedido completo lança, sem aviso, e nunca como pago", () => {
    expect(decide(full)).toMatchObject({ kind: "launch", warnings: [], order: { paid: false, address: "Rua Sete de Setembro, 115" } })
  })

  test("sem pagamento também lança", () => {
    expect(decide({ ...full, paymentMethod: undefined })).toMatchObject({ kind: "launch", order: { paymentMethod: null } })
  })

  test("diz que pagou: lança como não pago e avisa", () => {
    for (const r of [{ ...full, paid: true }, { ...full, intent: "COMPROVANTE" as const }]) {
      expect(decide(r)).toMatchObject({ kind: "launch", warnings: ["paid"], order: { paid: false } })
    }
  })

  test("troco menor que o total avisa", () => {
    expect(decide({ ...full, paymentMethod: "DINHEIRO", changeFor: 20 })).toMatchObject({ kind: "launch", warnings: ["change"], order: { changeFor: null } })
    expect(decide({ ...full, paymentMethod: "DINHEIRO", changeFor: 50 })).toMatchObject({ kind: "launch", warnings: [], order: { changeFor: 50 } })
  })

  // Total de `full` nestes testes: 2 pizzas.
  const total = orderOf(full).total
  test.each([
    ["o resto na outra", { paymentMethod: "DINHEIRO", secondPayment: "PIX", secondAmount: 10 }, "DINHEIRO", { method: "PIX", amount: 10 }],
    ["só o valor da primeira", { paymentMethod: "PIX", secondPayment: "DINHEIRO", paymentAmount: 10 }, "PIX", { method: "DINHEIRO", amount: total - 10 }],
    ["os dois valores, fechando", { paymentMethod: "PIX", secondPayment: "CARTAO", paymentAmount: 10, secondAmount: total - 10 }, "PIX", { method: "CARTAO", amount: total - 10 }],
    ["metade", { paymentMethod: "PIX", secondPayment: "CARTAO", splitHalf: true }, "PIX", { method: "CARTAO", amount: total / 2 }],
    ["a mesma forma duas vezes é uma só", { paymentMethod: "PIX", secondPayment: "PIX" }, "PIX", null],
  ] as const)("duas formas, %s", (_, said, paymentMethod, split) => {
    expect(decide({ ...full, ...said })).toMatchObject({ kind: "launch", order: { paymentMethod, split } })
  })

  test("duas formas sem os valores, ou que não fecham com o total: não imprime", () => {
    const two = { ...full, paymentMethod: "PIX", secondPayment: "DINHEIRO" } as const
    expect(missingOf(two)).toEqual(["quanto em cada forma: Pix e Dinheiro?"])
    const wrong = ["Pix e Dinheiro não fecham com o total: quanto em cada forma?"]
    expect(missingOf({ ...two, paymentAmount: 10, secondAmount: 500 })).toEqual(wrong)
    expect(missingOf({ ...two, paymentAmount: 500 })).toEqual(wrong)
  })

  test("o troco é só da parte em dinheiro, e o Pix de uma parte também pede para conferir", () => {
    const r = { ...full, paymentMethod: "DINHEIRO", secondPayment: "PIX", secondAmount: total - 10, changeFor: 20 } as const
    expect(decide(r)).toMatchObject({ kind: "launch", warnings: [], order: { changeFor: 20 } })
    expect(decide({ ...r, changeFor: 5 })).toMatchObject({ warnings: ["change"], order: { changeFor: null } })
    expect(decide({ ...r, paid: true })).toMatchObject({ warnings: ["paid"], order: { paid: false } })
  })

  test("segurado também leva os avisos de Pix e troco", () => {
    const noNumber: Reading = { ...full, address: { street: "Rua Sete de Setembro" } }
    expect(decide({ ...noNumber, paid: true })).toMatchObject({ kind: "hold", warnings: ["paid"], order: { paid: false } })
    expect(decide({ ...noNumber, paymentMethod: "DINHEIRO", changeFor: 20 })).toMatchObject({ kind: "hold", warnings: ["change"] })
    expect(decide(noNumber)).toMatchObject({ kind: "hold", warnings: [] })
  })

  test("endereço: falta, falta o número, ou S/N", () => {
    expect(missingOf({ ...full, address: undefined })).toEqual(["falta o endereço"])
    expect(missingOf({ ...full, address: { street: "Rua Sete de Setembro" } })).toEqual(["falta o número da casa"])
    expect(missingOf({ ...full, address: { street: "Sítio Boa Vista", number: "S/N" } })).toBe("launch")
    expect(missingOf({ ...full, address: undefined, pickup: true })).toBe("launch")
  })

  test("'um especial' segura com a pergunta do sabor", () => {
    const r: Reading = { ...full, unclear: [{ heard: "um especial", kind: "SABOR", options: [] }] }
    const d = decide(r)
    expect(d).toMatchObject({ kind: "hold" })
    expect(missingOf(r)).toEqual(blockingAsks(read(r), orderOf(r)).map((a) => a.text))
    expect(missingOf(r)).toEqual(['Qual o sabor de "um especial"?'])
  })

  test("item fora do cardápio segura", () => {
    expect(missingOf({ ...full, unknown: [{ heard: "pastel de camarão" }] })).toEqual(['Não temos "pastel de camarão". Quer trocar por outro?'])
    expect(missingOf({ unknown: [{ heard: "pastel de camarão" }], address })).toEqual(['Não temos "pastel de camarão". Quer trocar por outro?'])
  })

  test("muita quantidade do mesmo sabor segura", () => {
    expect(missingOf({ ...full, items: [{ name: "Pizza", quantity: 11 }] })).toEqual(["11 de Pizza, confere?"])
    expect(missingOf({ ...full, items: [{ name: "Pizza", quantity: 6 }, { name: "Pizza", quantity: 5, removals: ["Tomate"] }] })).toEqual(["11 de Pizza, confere?"])
    expect(missingOf({ ...full, items: [{ name: "Pizza", quantity: 10 }] })).toBe("launch")
    expect(missingOf({ ...full, items: [{ name: "Pizza", quantity: 99 }] })).toEqual(['quantidade estranha: "Pizza"'])
  })

  test("cliente desistiu: segura mesmo completo", () => {
    expect(missingOf({ ...full, intent: "CANCELAR" })).toEqual(["parece que o cliente desistiu"])
  })

  test("reclamação com pedido na tela: segura mesmo completo", () => {
    expect(missingOf({ ...full, intent: "RECLAMACAO" })).toEqual(["parece uma reclamação"])
    expect(decide({ intent: "RECLAMACAO" })).toEqual({ kind: "nothing" })
  })

  const held = (r: Reading, over: Parameters<typeof seen>[1]) => {
    const d = seen(r, over)
    return d.kind === "hold" ? d.missing : d.kind
  }
  const CUT = "o começo do pedido não aparece: suba a tela e faça outro print"

  test("áudio ou foto com o pedido completo: lança e avisa", () => {
    expect(seen(full, { unread: "AUDIO" })).toMatchObject({ kind: "launch", warnings: ["audio"] })
    expect(seen(full, { unread: "FOTO" })).toMatchObject({ kind: "launch", warnings: ["photo"] })
    expect(seen(full, { unread: null })).toMatchObject({ kind: "launch", warnings: ["media"] })
  })

  test("falta algo e há áudio: segura dizendo o que falta, porque pode estar no áudio", () => {
    expect(held({ ...full, address: undefined }, { unread: "AUDIO" })).toEqual(["falta o endereço", "mandou áudio: ouça antes"])
    expect(held({ ...full, address: undefined }, { unread: null })).toEqual(["falta o endereço", "pode ter áudio ou foto: confira a conversa"])
  })

  test("começo cortado segura o pedido que parece completo", () => {
    expect(held(full, { cutStart: true })).toEqual([CUT])
    expect(held(full, { unread: "AUDIO", cutStart: true })).toEqual([CUT, "mandou áudio: ouça antes"])
  })

  test("só áudio ou só foto, sem item nenhum, fica na faixa em vez de sumir", () => {
    expect(held({}, { unread: "AUDIO" })).toEqual(["mandou áudio: ouça antes"])
    expect(held({ address, paymentMethod: "PIX" }, { unread: "FOTO" })).toEqual(["mandou foto: veja antes"])
    expect(held({}, { unread: null })).toBe("nothing")
    expect(held({}, { cutStart: true })).toBe("nothing")
  })

  test("desistência e reclamação vêm antes da mídia", () => {
    expect(held({ ...full, intent: "CANCELAR" }, { unread: "AUDIO" })).toEqual(["parece que o cliente desistiu"])
    expect(held({ ...full, intent: "RECLAMACAO" }, { cutStart: true })).toEqual(["parece uma reclamação"])
  })

  test("sem itens, sem dúvidas e sem item desconhecido: nada", () => {
    expect(decide({})).toEqual({ kind: "nothing" })
    expect(decide({ address, paymentMethod: "PIX" })).toEqual({ kind: "nothing" })
    expect(decide({ intent: "CANCELAR" })).toEqual({ kind: "nothing" })
  })

  test("blockers continua igual", () => {
    const r: Reading = { items: [{ name: "Pizza" }] }
    expect(blockers(read(r), orderOf(r))).toEqual(["Qual o endereço pra entrega? Ou vai retirar?"])
  })
})

describe("o mesmo pedido", () => {
  const base = orderOf({ ...full, items: [{ name: "Pizza", quantity: 2 }, { name: "Coca-Cola 2 L", heard: "coca 2l" }] })

  test("itens em outra ordem, pagamento e observação não contam", () => {
    const other: ChatOrder = { ...base, items: [...base.items].reverse(), paymentMethod: "DINHEIRO", note: "portão azul", address: "rua sete de setembro , 115" }
    expect(sameContent(base, other)).toBe(true)
  })
  test("a mesma coisa em uma linha ou em duas", () => {
    const [pizza, coca] = base.items
    expect(sameContent(base, { ...base, items: [{ ...pizza, quantity: 1 }, coca, { ...pizza, quantity: 1 }] })).toBe(true)
  })
  test("quantidade, sem, retirada ou endereço diferente é outro pedido", () => {
    const [pizza, coca] = base.items
    for (const other of [
      { ...base, items: [{ ...pizza, quantity: 3 }, coca] },
      { ...base, items: [{ ...pizza, removals: ["Tomate"] }, coca] },
      { ...base, items: [pizza] },
      { ...base, pickup: true, address: null },
      { ...base, address: "Rua Sete de Setembro, 116" },
    ]) expect(sameContent(base, other)).toBe(false)
  })
})

describe("textos do aviso", () => {
  const notice = (r: Reading, over: Partial<Parameters<typeof launchNotice>[0]> = {}) =>
    launchNotice({ number: 12, who: "Maria", order: orderOf(r), warnings: [], mood: "ok", ...over }, catalog)

  test("lançado: o número e a impressora vêm primeiro, porque o iPhone corta o resto", () => {
    expect(notice(full)).toBe("✅ Nº 12 · Maria. Imprimindo. 2 Pizza. Rua Sete de Setembro, 115. Pix. R$ 34,00.")
    expect(notice({ items: [{ name: "Pizza", removals: ["Tomate"], extras: ["Bacon"] }], pickup: true })).toBe(
      "✅ Nº 12 · Maria. Imprimindo. 1 Pizza (sem tomate, + Bacon). Retirada. Pagamento a combinar. R$ 21,00.",
    )
    expect(notice({ ...full, items: [{ name: "Pizza" }] }, { who: null })).toBe("✅ Nº 12. Imprimindo. 1 Pizza. Rua Sete de Setembro, 115. Pix. Entrega R$ 5,00. R$ 22,00.")
    expect(notice({ ...full, address: { ...address, neighborhood: "Centro" }, paymentMethod: "DINHEIRO", changeFor: 50 })).toBe(
      "✅ Nº 12 · Maria. Imprimindo. 2 Pizza. Rua Sete de Setembro, 115 - Centro. Dinheiro, troco pra R$ 50,00. R$ 34,00.",
    )
  })

  test("conferências e situação da impressora", () => {
    const rest = "2 Pizza. Rua Sete de Setembro, 115. Pix. R$ 34,00."
    expect(notice(full, { warnings: ["paid"] })).toBe(`✅ Nº 12 · Maria. Imprimindo. Diz que pagou: confira o Pix. ${rest}`)
    expect(notice(full, { warnings: ["change"] })).toBe(`✅ Nº 12 · Maria. Imprimindo. Confira o troco. ${rest}`)
    expect(notice(full, { mood: "offline" })).toBe(`✅ Nº 12 · Maria. ⚠️ Impressora desligada: sai quando ela voltar. ${rest}`)
    expect(notice(full, { mood: "closed" })).toBe(`✅ Nº 12 · Maria. ⚠️ Loja fechada no painel: o cupom pode demorar. ${rest}`)
    expect(notice(full, { mood: "manual" })).toBe(`✅ Nº 12 · Maria. ⚠️ Não imprime sozinho: imprima pelo painel. ${rest}`)
  })

  test("o que não imprimiu começa sempre igual", () => {
    expect(holdNotice("Maria", ["falta o número da casa"])).toBe("❌ NÃO IMPRIMIU. Maria: falta o número da casa.")
    expect(holdNotice("Maria", ["falta o endereço", "Quantos de Pizza?"])).toBe("❌ NÃO IMPRIMIU. Maria: falta o endereço; Quantos de Pizza?")
    expect(holdNotice(null, ["falta o endereço"])).toBe("❌ NÃO IMPRIMIU. Falta o endereço.")
    expect(takenNotice("Maria", 12, ["paid"])).toBe("❌ NÃO IMPRIMIU. Maria já tem o nº 12. Mude no painel. Diz que pagou: confira o Pix.")
    expect(takenNotice(null, 12)).toBe("❌ NÃO IMPRIMIU. Esse endereço já tem o nº 12. Mude no painel.")
    expect(reviewNotice("Maria", orderOf(full), catalog, ["paid", "change"])).toBe(
      "❌ NÃO IMPRIMIU. Maria: confira na Fila. Diz que pagou: confira o Pix. Confira o troco. 2 Pizza. Rua Sete de Setembro, 115. Pix. R$ 34,00.",
    )
    for (const n of [NOTICE.nothing, NOTICE.failed, NOTICE.limited]) expect(n).toMatch(/^❌ NÃO IMPRIMIU\. /)
  })

  test("sem resultado ainda não parece que deu certo", () => {
    expect([NOTICE.waiting, NOTICE.reading]).toEqual(["⏳ Ainda lendo. Confira na Fila.", "⏳ Já estou lendo esse print. Confira na Fila."])
    expect(repeatedNotice(12)).toBe("✅ Esse já entrou: nº 12. Não imprimi de novo.")
  })
})
