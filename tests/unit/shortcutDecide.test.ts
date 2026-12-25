import { describe, expect, test } from "vitest"
import { sameContent } from "@/lib/orders/twin"
import { decideSnap } from "@/lib/shortcut/decide"
import { holdNotice, launchNotice, NOTICE, reviewNotice } from "@/lib/shortcut/notice"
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

  test("áudio, foto ou começo cortado seguram o pedido que parece completo", () => {
    expect(held(full, { unread: "AUDIO" })).toEqual(["mandou áudio: ouça antes"])
    expect(held(full, { unread: "FOTO" })).toEqual(["mandou foto: veja antes"])
    expect(held(full, { cutStart: true })).toEqual([CUT])
    expect(held(full, { unread: "AUDIO", cutStart: true })).toEqual(["mandou áudio: ouça antes", CUT])
    // Sem saber se havia mídia, também não imprime.
    expect(held(full, { unread: null })).toEqual(["pode ter áudio ou foto: confira a conversa"])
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

  test("lançado", () => {
    expect(notice(full)).toBe("Nº 12 · Maria: 2 Pizza. Rua Sete de Setembro, 115. Pix. R$ 34,00. Imprimindo.")
    expect(notice({ items: [{ name: "Pizza", removals: ["Tomate"], extras: ["Bacon"] }], pickup: true })).toBe(
      "Nº 12 · Maria: 1 Pizza (sem tomate, + Bacon). Retirada. Pagamento a combinar. R$ 21,00. Imprimindo.",
    )
    expect(notice({ ...full, items: [{ name: "Pizza" }] }, { who: null })).toBe("Nº 12: 1 Pizza. Rua Sete de Setembro, 115. Pix. Entrega R$ 5,00. R$ 22,00. Imprimindo.")
    expect(notice({ ...full, address: { ...address, neighborhood: "Centro" }, paymentMethod: "DINHEIRO", changeFor: 50 })).toBe(
      "Nº 12 · Maria: 2 Pizza. Rua Sete de Setembro, 115 - Centro. Dinheiro, troco pra R$ 50,00. R$ 34,00. Imprimindo.",
    )
  })

  test("conferências e situação da impressora", () => {
    const head = "Nº 12 · Maria: 2 Pizza. Rua Sete de Setembro, 115. Pix. R$ 34,00."
    expect(notice(full, { warnings: ["paid"] })).toBe(`${head} Diz que pagou: confira o Pix. Imprimindo.`)
    expect(notice(full, { warnings: ["change"] })).toBe(`${head} Confira o troco. Imprimindo.`)
    expect(notice(full, { mood: "offline" })).toBe(`${head} Impressora desligada: sai quando ela voltar.`)
    expect(notice(full, { mood: "closed" })).toBe(`${head} Loja fechada no painel: o cupom pode demorar.`)
    expect(notice(full, { mood: "manual" })).toBe(`${head} Não imprime sozinho: imprima pelo painel.`)
  })

  test("segurado, conferência e os fixos", () => {
    expect(holdNotice("Maria", ["falta o número da casa"])).toBe("Maria: falta o número da casa. Não imprimi.")
    expect(holdNotice("Maria", ["falta o endereço", "Quantos de Pizza?"])).toBe("Maria: falta o endereço; Quantos de Pizza? Não imprimi.")
    expect(holdNotice(null, ["falta o endereço"])).toBe("Falta o endereço. Não imprimi.")
    expect(reviewNotice("Maria", orderOf(full), catalog)).toBe("Maria: 2 Pizza. Rua Sete de Setembro, 115. Pix. R$ 34,00. Confira na Fila.")
    expect(reviewNotice("Maria", orderOf(full), catalog, ["paid", "change"])).toBe(
      "Maria: 2 Pizza. Rua Sete de Setembro, 115. Pix. R$ 34,00. Diz que pagou: confira o Pix. Confira o troco. Confira na Fila.",
    )
    expect(NOTICE).toEqual({
      received: "Recebi. Veja na Fila.",
      nothing: "Não achei pedido nesse print.",
      failed: "Não deu certo. Lance pelo painel.",
      reading: "Já estou lendo esse print.",
      limited: "Muitos prints agora. Espere uns minutos ou lance pelo painel.",
    })
  })
})
