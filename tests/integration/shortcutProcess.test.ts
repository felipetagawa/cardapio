import { beforeEach, expect, test, vi } from "vitest"
import { loadCatalog } from "@/lib/catalog"
import { applyOrderAction, createOrder, deleteOrder, listQueue, setStoreOpen } from "@/lib/orders/service"
import prisma from "@/lib/prisma"
import { getHeldInput, launchHeld, listHeld } from "@/lib/shortcut/panel"
import { receiveSnap } from "@/lib/shortcut/process"
import { VoiceUpstreamError } from "@/lib/voice/gemini"
import type { Reading } from "../fixtures/whatsappChats"
import { processSnap } from "../fixtures/snap"
import { toRaw } from "../fixtures/whatsappRun"
import { resetDevices, resetOrders, resetPrinting } from "./db"

const understandSnap = vi.fn()
vi.mock("@/lib/orders/service", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/orders/service")>()
  return { ...real, createOrder: vi.fn(real.createOrder) }
})
vi.mock("@/lib/voice/gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/voice/gemini")>()),
  understandSnap: (...args: unknown[]) => understandSnap(...args),
}))

const usage = { promptTokens: 1500, outputTokens: 150, totalTokens: 1650 }
const address = { street: "Rua Sete de Setembro", number: "115" }
const full: Reading = { items: [{ name: "Pizza", quantity: 2 }], address, paymentMethod: "PIX" }
const noNumber: Reading = { ...full, address: { street: address.street } }

let logs: unknown[][]
const catalog = await loadCatalog()
const raw = (r: Reading, title = "Maria", transcript = "cliente: quero 2 pizza") => ({
  ...(toRaw(r, catalog) as object),
  contactTitle: title,
  transcript,
  unread: "NENHUM",
  cutStart: false,
})
/** O que o Gemini vai responder nas próximas leituras, na ordem (a última se repete). */
function reads(...answers: object[]) {
  understandSnap.mockReset()
  answers.forEach((a, i) => (i === answers.length - 1 ? understandSnap.mockResolvedValue({ raw: a, usage }) : understandSnap.mockResolvedValueOnce({ raw: a, usage })))
}
let images = 0
const image = (content = `print ${++images}`) => ({ data: Buffer.from(content), mimeType: "image/jpeg" })
const NOW = new Date("2026-12-24T22:00:00Z")
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const snap = (img = image(), now = NOW) => processSnap(img, "aparelho-1", now)
const rows = () => prisma.shortcutRead.findMany({ orderBy: { id: "asc" } })
const statuses = async () => (await rows()).map((r) => r.status)
const orders = () => prisma.order.findMany({ orderBy: { id: "asc" } })
const station = () => prisma.printStation.create({ data: { tokenHash: "x", lastSeenAt: NOW, printerConnected: true, printerState: "ok" } })

beforeEach(async () => {
  await prisma.shortcutRead.deleteMany()
  await resetPrinting()
  await resetOrders()
  await resetDevices()
  await setStoreOpen(true)
  logs = []
  vi.spyOn(console, "info").mockImplementation((...args) => void logs.push(args))
  vi.spyOn(console, "error").mockImplementation((...args) => void logs.push(args))
  vi.stubEnv("GEMINI_API_KEY", "teste")
  reads(raw(full))
})

test("responde que recebeu antes de a IA terminar, com o print já gravado", async () => {
  let release!: () => void
  understandSnap.mockReset()
  understandSnap.mockImplementation(() => new Promise((resolve) => (release = () => resolve({ raw: raw(full), usage }))))
  const { notice, reading } = await receiveSnap(image(), "aparelho-1", NOW)
  expect(notice).toBe("⏳ Ainda lendo. Confira na Fila.")
  expect(await statuses()).toEqual(["READING"])
  await vi.waitFor(() => expect(understandSnap).toHaveBeenCalled())
  release()
  await reading
  expect(await statuses()).toEqual(["LAUNCHED"])
})

test("se o print não puder ser gravado, não diz que recebeu", async () => {
  // O banco recusa a linha sem aparelho.
  expect(await receiveSnap(image(), null as never, NOW)).toEqual({ notice: "❌ NÃO IMPRIMIU. Não deu certo: lance pelo painel.", reading: null })
  expect(await rows()).toEqual([])
})

test("dois prints seguidos do mesmo contato: o segundo espera o primeiro, mesmo lido antes", async () => {
  const firstImage = image()
  let release!: () => void
  understandSnap.mockReset()
  understandSnap.mockImplementation((img: { data: Buffer }, previous: string | null) => {
    if (img.data.equals(firstImage.data)) return new Promise((resolve) => (release = () => resolve({ raw: raw(noNumber, "Maria", "cliente: 2 pizza"), usage })))
    return Promise.resolve({ raw: previous ? raw(full, "Maria", "tudo junto") : raw({ paymentMethod: "PIX" }, "Maria", "cliente: 2 pizza\ncliente: 115"), usage })
  })
  const first = await receiveSnap(firstImage, "aparelho-1", NOW)
  const second = await receiveSnap(image(), "aparelho-1", at(0.05))
  // A leitura do segundo já acabou, e ele não pode decidir sozinho.
  await vi.waitFor(() => expect(understandSnap).toHaveBeenCalledTimes(2))
  await new Promise((resolve) => setTimeout(resolve, 300))
  expect(await statuses()).toEqual(["READING", "READING"])
  release()
  expect(await first.reading).toBe("❌ NÃO IMPRIMIU. Maria: falta o número da casa.")
  expect(await second.reading).toMatch(/^✅ Nº 1 · Maria\. .*2 Pizza/)
  expect(understandSnap.mock.calls.map((c) => c[1])).toEqual([null, null, "cliente: 2 pizza"])
  expect(await statuses()).toEqual(["CLOSED", "LAUNCHED"])
})

test("pedido completo: entra na fila, cria o cupom e avisa", async () => {
  await station()
  expect(await snap()).toBe("✅ Nº 1 · Maria. Imprimindo. 2 Pizza. Rua Sete de Setembro, 115. Pix. R$ 34,00.")
  const [order] = await orders()
  expect(order).toMatchObject({ stage: "QUEUED", source: "SHORTCUT", customerName: "Maria", paid: false, deliveryFee: 0, total: 34 })
  expect(order.sourceRef).toMatch(/^print:[0-9a-f]{64}$/)
  expect(await prisma.printJob.findMany()).toMatchObject([{ orderId: order.id, kind: "NEW", status: "PENDING" }])
  expect(await rows()).toMatchObject([{ status: "LAUNCHED", orderId: order.id, contactKey: "nome:maria", deviceId: "aparelho-1" }])
  expect(await listQueue(NOW)).toHaveLength(1)
})

test("taxa de R$ 5 abaixo de R$ 30, como no site", async () => {
  reads(raw({ ...full, items: [{ name: "Pizza" }] }))
  expect(await snap()).toContain("Entrega R$ 5,00. R$ 22,00.")
  expect((await orders())[0]).toMatchObject({ deliveryFee: 5, total: 22 })
})

test("'já paguei' entra como não pago", async () => {
  reads(raw({ ...full, paid: true }))
  expect(await snap()).toContain("Diz que pagou: confira o Pix.")
  expect((await orders())[0].paid).toBe(false)
})

test("contato que é um número vira o telefone do pedido", async () => {
  reads(raw(full, "+55 17 90000-0001"))
  await snap()
  expect((await orders())[0]).toMatchObject({ customerPhone: "5517900000001", customerName: null })
})

test("o aviso diz como está a impressora", async () => {
  expect(await snap()).toContain("Não imprime sozinho: imprima pelo painel.")
  await station()
  await setStoreOpen(false)
  reads(raw({ ...full, address: { ...address, number: "116" } }, "Ana"))
  expect(await snap()).toContain("Loja fechada no painel")
  await prisma.printStation.updateMany({ data: { printerConnected: false } })
  await setStoreOpen(true)
  reads(raw({ ...full, address: { ...address, number: "117" } }, "Bia"))
  expect(await snap()).toContain("Impressora desligada: sai quando ela voltar.")
})

test("faltou o número: segura, e o print seguinte é lido junto e lança um só", async () => {
  reads(raw(noNumber, "Maria", "cliente: 2 pizza na rua sete de setembro"))
  expect(await snap()).toBe("❌ NÃO IMPRIMIU. Maria: falta o número da casa.")
  expect(await orders()).toHaveLength(0)
  expect(await rows()).toMatchObject([{ status: "HELD", missing: ["falta o número da casa"], text: "cliente: 2 pizza na rua sete de setembro", draft: { name: null } }])

  // O segundo print mostra só o fim: sozinho não é pedido nenhum.
  reads(raw({ paymentMethod: "PIX" }, "Maria", "cliente: 2 pizza na rua sete de setembro\ncliente: 115"), raw(full, "Maria", "tudo junto"))
  expect(await snap(image(), at(3))).toMatch(/^✅ Nº 1 · Maria\. .*2 Pizza/)
  expect(understandSnap.mock.calls.map((c) => c[1])).toEqual([null, "cliente: 2 pizza na rua sete de setembro"])
  expect(await orders()).toHaveLength(1)
  expect(await statuses()).toEqual(["CLOSED", "LAUNCHED"])
})

// Um segurado do contato e, depois, um print que sozinho já está completo: a leitura junta pode somar
// o pedido de outra pessoa com o mesmo nome no topo.
const twoPizzasMore: Reading = { ...full, items: [{ name: "Pizza", quantity: 4 }] }
async function completeAfterHeld(title: string, joined: Reading) {
  reads(raw(noNumber, title))
  await snap()
  reads(raw(full, title), raw(joined, title))
  return snap(image(), at(1))
}

test("mesmo nome: se juntar muda o pedido, segura e não perde o anterior", async () => {
  expect(await completeAfterHeld("Maria", twoPizzasMore)).toBe("❌ NÃO IMPRIMIU. Maria: confira se é a mesma pessoa.")
  expect(await orders()).toHaveLength(0)
  expect(await rows()).toMatchObject([
    { status: "HELD", missing: ["falta o número da casa"] },
    { status: "HELD", missing: ["confira se é a mesma pessoa"] },
  ])
})

// 26/12: "2 carne" e "Moida especial" em duas linhas foram lidos de um jeito sozinhos e de outro juntos.
test("mesmo nome e mesma conversa: lido de dois jeitos, fica uma linha só na faixa", async () => {
  const start = "cliente: Boa noite\nloja: Boa noite\ncliente: 2 de queijo\ncliente: 2 carne\ncliente: Moida especial"
  reads(raw({ ...full, address: undefined }, "Carlos", start))
  await snap()
  reads(raw(full, "Carlos", `${start}\nloja: Qual o endereço?\ncliente: Rua Sete de Setembro 115`), raw(twoPizzasMore, "Carlos", start))
  expect(await snap(image(), at(1))).toBe("❌ NÃO IMPRIMIU. Carlos: li de dois jeitos: confira os itens e o endereço.")
  expect(await orders()).toHaveLength(0)
  expect(await statuses()).toEqual(["CLOSED", "HELD"])
  expect((await getHeldInput((await rows())[1].id)).input).toMatchObject({ address: "Rua Sete de Setembro, 115" })
})

test("mesmo nome, só o cumprimento igual: continua podendo ser outra pessoa", async () => {
  reads(raw(noNumber, "Maria", "cliente: Boa noite\ncliente: tudo bem?\ncliente: 2 pizza"))
  await snap()
  reads(raw(twoPizzasMore, "Maria", "cliente: Boa noite\ncliente: tudo bem?\ncliente: 4 pizza"))
  expect(await snap(image(), at(1))).toBe("❌ NÃO IMPRIMIU. Maria: confira se é a mesma pessoa.")
  expect(await statuses()).toEqual(["HELD", "HELD"])
})

test("mesmo nome: se juntar dá o mesmo pedido, lança e fecha o segurado", async () => {
  expect(await completeAfterHeld("Maria", { ...full, paymentMethod: "DINHEIRO" })).toContain("Nº 1 · Maria")
  expect(await statuses()).toEqual(["CLOSED", "LAUNCHED"])
})

test("com número de telefone no topo, a leitura junta vale", async () => {
  expect(await completeAfterHeld("+55 17 90000-0001", twoPizzasMore)).toMatch(/^✅ Nº 1 · \+55 17 90000-0001\. .*4 Pizza\./)
  expect(await statuses()).toEqual(["CLOSED", "LAUNCHED"])
})

// Impressão direta desligada: o primeiro print espera na faixa e alguém lança por lá.
async function launchedByHand() {
  await prisma.storeSetting.update({ where: { id: 1 }, data: { snapAutoLaunch: false } })
  await snap()
  const [held] = await rows()
  return launchHeld(held.id, (await getHeldInput(held.id)).input!, NOW)
}

test("desligado: o mesmo pedido depois de lançado à mão não volta para conferir", async () => {
  await launchedByHand()
  expect(await snap(image(), at(1))).toBe("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  expect(await listHeld(at(2))).toMatchObject([{ note: "esse já entrou, é o nº 1" }])
  expect(await orders()).toHaveLength(1)
})

test("desligado: pedido diferente do já lançado fica na faixa avisando o número", async () => {
  await launchedByHand()
  reads(raw(twoPizzasMore))
  expect(await snap(image(), at(1))).toBe("❌ NÃO IMPRIMIU. Maria já tem o nº 1. Mude no painel.")
  expect(await listHeld(at(2))).toMatchObject([{ who: "Maria", missing: ["já tem o nº 1"] }])
  expect(await orders()).toHaveLength(1)
})

test("desligado: com o pedido cancelado, o print volta a esperar conferência", async () => {
  const order = await launchedByHand()
  await applyOrderAction(order.id, "cancel")
  expect(await snap(image(), at(1))).toContain("confira na Fila.")
  expect(await listHeld(at(2))).toMatchObject([{ missing: [] }])
  expect(await orders()).toHaveLength(1)
})

test("pedido que já entrou: o aviso do Pix vai junto, e o pedido não muda", async () => {
  await snap()
  reads(raw({ ...full, paid: true }))
  expect(await snap(image(), at(1))).toBe("✅ Esse já entrou: nº 1. Não imprimi de novo. Diz que pagou: confira o Pix.")
  reads(raw({ ...twoPizzasMore, paid: true }))
  expect(await snap(image(), at(2))).toBe("❌ NÃO IMPRIMIU. Maria já tem o nº 1. Mude no painel. Diz que pagou: confira o Pix.")
  expect((await orders()).map((o) => o.paid)).toEqual([false])
})

test("áudio com o pedido completo: entra, e o aviso fica no iPhone e na faixa", async () => {
  reads({ ...raw(full), unread: "AUDIO" })
  expect(await snap()).toMatch(/^✅ Nº 1 · Maria.*Mandou áudio: ouça\./)
  expect(await orders()).toHaveLength(1)
  expect(await listHeld(at(1))).toMatchObject([{ who: "Maria", note: "entrou com o nº 1", warnings: ["Mandou áudio: ouça."] }])
})

test("áudio com o pedido incompleto: não cria pedido e diz o que falta", async () => {
  reads({ ...raw(noNumber), unread: "AUDIO" })
  expect(await snap()).toBe("❌ NÃO IMPRIMIU. Maria: falta o número da casa; mandou áudio: ouça antes.")
  expect(await orders()).toHaveLength(0)
})

test("começo cortado e depois o resto: o print seguinte é lido junto e lança um só", async () => {
  reads({ ...raw(noNumber, "Maria", "cliente: e mais 1 de frango"), cutStart: true })
  expect(await snap()).toBe("❌ NÃO IMPRIMIU. Maria: o começo do pedido não aparece: suba a tela e faça outro print.")
  reads(raw(noNumber, "Maria", "cliente: 2 pizza\ncliente: e mais 1 de frango"), raw(full, "Maria", "tudo junto"))
  expect(await snap(image(), at(1))).toContain("Nº 1 · Maria")
  expect(await statuses()).toEqual(["CLOSED", "LAUNCHED"])
})

// Duas Marias salvas com o mesmo nome. A primeira espera na faixa, sem o endereço.
const DOUBT = "confira se é a mesma pessoa"
const noAddress: Reading = { ...full, address: undefined }
const chicken: Reading = { items: [{ name: "Frango", quantity: 3 }], address: { street: "Rua Quinze de Novembro", number: "30" }, paymentMethod: "PIX" }
const FIRST = "cliente: Boa noite\ncliente: 2 de pizza\ncliente: pix"
async function firstMaria() {
  reads(raw(noAddress, "Maria", FIRST))
  await snap()
}
const heldItems = async (index: number) => (await getHeldInput((await rows())[index].id)).input!.items.map((i) => i.quantity)

test("duas Marias: o endereço de uma não entra no pedido parado da outra", async () => {
  await firstMaria()
  reads(raw({}, "Maria", "cliente: Boa noite\ncliente: Rua Quinze de Novembro 30\ncliente: pix"), raw({ ...full, address: chicken.address }, "Maria", "tudo junto"))
  expect(await snap(image(), at(40))).toBe(`❌ NÃO IMPRIMIU. Maria: ${DOUBT}.`)
  expect(await orders()).toHaveLength(0)
  expect(await rows()).toMatchObject([{ status: "HELD", missing: ["falta o endereço"] }, { status: "HELD", missing: [DOUBT] }])
})

test("duas Marias sem endereço: duas linhas, e os itens não se misturam", async () => {
  await firstMaria()
  reads(raw({ ...chicken, address: undefined }, "Maria", "cliente: Boa noite\ncliente: 3 de frango\ncliente: pix"))
  expect(await snap(image(), at(5))).toBe(`❌ NÃO IMPRIMIU. Maria: ${DOUBT}; falta o endereço.`)
  expect(await statuses()).toEqual(["HELD", "HELD"])
  expect([await heldItems(0), await heldItems(1)]).toEqual([[2], [3]])
})

test("duas Marias: a que se completa entra, e a outra continua na faixa", async () => {
  await firstMaria()
  reads(raw({ ...chicken, address: undefined }, "Maria", "cliente: 3 de frango"))
  await snap(image(), at(5))
  reads(raw(full, "Maria", `${FIRST}\nloja: Qual o endereço?\ncliente: Rua Sete de Setembro 115`))
  expect(await snap(image(), at(10))).toMatch(/^✅ Nº 1 · Maria\. .*2 Pizza/)
  expect(await statuses()).toEqual(["CLOSED", "HELD", "LAUNCHED"])
})

test("na dúvida, repetir o print não faz o pedido passar sem ninguém conferir", async () => {
  await firstMaria()
  for (const minute of [5, 6]) {
    reads(raw(chicken, "Maria", "cliente: 3 de frango\ncliente: Rua Quinze de Novembro 30"))
    expect(await snap(image(), at(minute))).toBe(`❌ NÃO IMPRIMIU. Maria: ${DOUBT}.`)
  }
  expect(await orders()).toHaveLength(0)
  expect(await statuses()).toEqual(["HELD", "CLOSED", "HELD"])
})

test("duas Marias com o mesmo pedido: a completa entra, e a primeira não some da faixa", async () => {
  await firstMaria()
  reads(raw({ ...full, address: chicken.address }, "Maria", "cliente: me vê duas pizzas\ncliente: Rua Quinze de Novembro 30"))
  expect(await snap(image(), at(5))).toMatch(/^✅ Nº 1 · Maria/)
  expect(await statuses()).toEqual(["HELD", "LAUNCHED"])
})

test("o áudio saiu da tela, mas a loja escreveu o resumo: entra", async () => {
  reads({ ...raw({}, "Maria", "cliente: [áudio]"), unread: "AUDIO" })
  await snap()
  reads(raw(full, "Maria", "loja: Fechado: 2 pizza, Rua Sete de Setembro 115, pix\ncliente: isso"))
  expect(await snap(image(), at(2))).toMatch(/^✅ Nº 1 · Maria/)
})

test("print sem nada de novo não vira outra linha", async () => {
  await firstMaria()
  reads(raw({}, "Maria", "cliente: ok obrigada"), raw(noAddress, "Maria", FIRST))
  expect(await snap(image(), at(3))).toBe("❌ NÃO IMPRIMIU. Não achei pedido nesse print.")
  expect(await statuses()).toEqual(["HELD", "CLOSED"])
})

test("a resposta que demorou 50 minutos ainda completa o pedido", async () => {
  await firstMaria()
  reads(raw({}, "Maria", "cliente: 2 de pizza\ncliente: Rua Sete de Setembro 115"), raw(full, "Maria", "tudo junto"))
  expect(await snap(image(), at(50))).toMatch(/^✅ Nº 1 · Maria/)
  expect(await statuses()).toEqual(["CLOSED", "LAUNCHED"])
})

test("print segurado há mais de 1 hora não é juntado", async () => {
  reads(raw(noNumber))
  await snap()
  reads(raw(noNumber))
  await snap(image(), at(61))
  expect(understandSnap).toHaveBeenCalledTimes(1)
  expect(understandSnap.mock.calls[0][1]).toBeNull()
})

test("segurar de novo fecha o segurado anterior do contato", async () => {
  reads(raw(noNumber))
  await snap()
  reads(raw(noNumber), raw(noNumber))
  await snap(image(), at(1))
  expect(await statuses()).toEqual(["CLOSED", "HELD"])
})

test("não é conversa: nenhum pedido entra", async () => {
  reads(raw({}, "", ""))
  expect(await snap()).toBe("❌ NÃO IMPRIMIU. Não achei pedido nesse print.")
  expect(await statuses()).toEqual(["CLOSED"])
  expect(await orders()).toHaveLength(0)
})

test("a mesma imagem duas vezes: um pedido e o mesmo aviso", async () => {
  const img = image()
  const first = await snap(img)
  expect(await snap(img, at(1))).toBe(first)
  expect(await orders()).toHaveLength(1)
  expect(understandSnap).toHaveBeenCalledTimes(1)
})

test("a mesma imagem enquanto a primeira ainda está sendo lida", async () => {
  let release!: () => void
  understandSnap.mockReset()
  understandSnap.mockImplementation(() => new Promise((resolve) => (release = () => resolve({ raw: raw(full), usage }))))
  const img = image()
  const first = snap(img)
  await vi.waitFor(() => expect(understandSnap).toHaveBeenCalled())
  expect(await snap(img, new Date(NOW.getTime() + 5_000))).toBe("⏳ Já estou lendo esse print. Confira na Fila.")
  release()
  expect(await first).toMatch(/^✅ Nº 1/)
})

test("leitura que morreu no meio recomeça depois de um minuto", async () => {
  const img = image()
  understandSnap.mockReset()
  understandSnap.mockReturnValue(new Promise(() => {}))
  void snap(img)
  await vi.waitFor(() => expect(understandSnap).toHaveBeenCalled())
  reads(raw(full))
  expect(await snap(img, at(2))).toMatch(/^✅ Nº 1/)
  expect(await statuses()).toEqual(["LAUNCHED"])
})

test("imagens diferentes com o mesmo pedido, juntas: um pedido só", async () => {
  const [a, b] = await Promise.all([snap(), snap()])
  expect(await orders()).toHaveLength(1)
  expect([a, b].filter((n) => n.startsWith("✅ Nº 1 · "))).toHaveLength(1)
  expect([a, b]).toContain("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  expect((await statuses()).sort()).toEqual(["CLOSED", "LAUNCHED"])
})

test("mesmo nome, pedido diferente: não lança e fica na faixa", async () => {
  await snap()
  reads(raw({ ...full, items: [{ name: "Frango" , quantity: 3 }] }))
  expect(await snap(image(), at(20))).toBe("❌ NÃO IMPRIMIU. Maria já tem o nº 1. Mude no painel.")
  expect(await orders()).toHaveLength(1)
  expect(await rows()).toMatchObject([{ status: "LAUNCHED" }, { status: "HELD", missing: ["já tem o nº 1"], notice: "❌ NÃO IMPRIMIU. Maria já tem o nº 1. Mude no painel." }])
})

test("pedido anterior cancelado ou apagado não segura o novo", async () => {
  await snap()
  await applyOrderAction((await orders())[0].id, "cancel")
  expect(await snap(image(), at(5))).toMatch(/^✅ Nº 2 · Maria/)
  await deleteOrder((await orders())[1].id)
  expect(await snap(image(), at(10))).toMatch(/^✅ Nº \d · Maria/)
  expect(await orders()).toHaveLength(2)
})

test("o pedido de ontem não segura o de hoje", async () => {
  await snap(image(), at(-24 * 60))
  expect(await snap()).toMatch(/^✅ Nº 1 · Maria/)
})

test("o nome do pedido vem do topo do print, sem o bairro, e não do pedaço que a IA escolheu", async () => {
  reads({ ...raw(full, "Jorja Costa Lúcia"), customerName: "Jorja Costa" })
  await snap()
  expect((await orders())[0].customerName).toBe("Lúcia")
})

test("duas formas sem os valores espera, e o print com a resposta imprime com os dois valores", async () => {
  const two = { ...full, paymentMethod: "PIX", secondPayment: "DINHEIRO" } as const
  const asked = "cliente: quero 2 pizza\ncliente: pix e dinheiro\nloja: quanto em cada?"
  reads(raw(two, "Maria", asked))
  expect(await snap()).toBe("❌ NÃO IMPRIMIU. Maria: quanto em cada forma: Pix e Dinheiro?")
  expect(await orders()).toEqual([])

  reads(raw({ ...two, paymentAmount: 10 }, "Maria", `${asked}\ncliente: 10 no pix`))
  expect(await snap(image(), at(1))).toMatch(/^✅ Nº 1/)
  const [order] = await orders()
  expect(order).toMatchObject({ paymentMethod: "PIX", splitMethod: "DINHEIRO", splitAmount: order.total - 10 })
  expect(await statuses()).not.toContain("HELD")
})

test("topo só com o bairro: o pedido entra sem nome, e não com o bairro no lugar", async () => {
  reads({ ...raw(full, "Jorja Costa"), customerName: "Jorja Costa" })
  expect(await snap()).toMatch(/^✅ Nº 1/)
  expect((await orders())[0].customerName).toBeNull()
})

test("contato que é um número: vale o nome dito na conversa", async () => {
  reads({ ...raw(full, "+55 17 90000-0001"), customerName: "Lúcia" })
  await snap()
  expect((await orders())[0].customerName).toBe("Lúcia")
})

// Dois prints da mesma conversa com o topo lido diferente: já saíram dois cupons do mesmo pedido.
test.each([["Jorja Costa"], [""]])("mesmo pedido e endereço, com o topo lido como %j: não repete", async (title) => {
  reads(raw(full, "Jorja Costa Lúcia"))
  await snap()
  reads(raw(full, title))
  expect(await snap(image(), at(3))).toBe("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  expect(await orders()).toHaveLength(1)
})

test("os dois prints ao mesmo tempo, com o topo lido diferente: um pedido só", async () => {
  for (let i = 0; i < 5; i++) {
    await prisma.shortcutRead.deleteMany()
    await resetOrders()
    await setStoreOpen(true)
    reads(raw(full, "Jorja Costa Lúcia"), raw(full, "Jorja Costa"))
    const notices = await Promise.all([snap(), snap()])
    expect(await orders()).toHaveLength(1)
    expect(notices).toContain("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  }
})

test("mesmo endereço com outro nome e outros itens: fica na faixa", async () => {
  await snap()
  reads(raw({ ...full, items: [{ name: "Frango", quantity: 3 }] }, "João"))
  expect(await snap(image(), at(3))).toBe("❌ NÃO IMPRIMIU. Esse endereço já tem o nº 1. Mude no painel.")
  expect(await orders()).toHaveLength(1)
  expect(await rows()).toMatchObject([{ status: "LAUNCHED" }, { status: "HELD", missing: ["esse endereço já tem o nº 1"] }])
})

test("retirada igual com outro nome: podem ser duas pessoas, fica na faixa", async () => {
  const pickup: Reading = { items: full.items, pickup: true, paymentMethod: "PIX" }
  reads(raw(pickup))
  await snap()
  // O nome dito é o mesmo, e nem assim é recusado: duas Marias podem pedir igual.
  reads({ ...raw(pickup, "Centro Maria"), customerName: "Maria" })
  expect(await snap(image(), at(3))).toBe("❌ NÃO IMPRIMIU. Centro Maria: parece igual ao nº 1.")
  expect(await rows()).toMatchObject([{ status: "LAUNCHED" }, { status: "HELD" }])
})

test("outra pessoa em outro endereço, no mesmo minuto: entra", async () => {
  await snap()
  reads(raw({ ...full, address: { street: "Rua Quinze de Novembro", number: "470" } }, "João"))
  expect(await snap()).toMatch(/^✅ Nº 2 · João/)
})

test("com outro nome, o pedido igual só conta como repetido por meia hora", async () => {
  await snap()
  reads(raw(full, "João"))
  expect(await snap(image(), at(31))).toMatch(/^✅ Nº 2 · João/)
})

test("a leitura morreu com o pedido já criado: ler de novo não o toma por outro igual", async () => {
  const img = image()
  await snap(img)
  await prisma.shortcutRead.updateMany({ data: { status: "READING" } })
  expect(await snap(img, at(2))).toMatch(/^✅ Nº 1 · Maria/)
  expect(await statuses()).toEqual(["LAUNCHED"])
})

test("sem contato, só o mesmo pedido das últimas 2 horas conta como repetido", async () => {
  reads(raw(full, ""))
  expect(await snap()).toMatch(/^✅ Nº 1\. .*2 Pizza/)
  expect(await snap(image(), at(30))).toBe("✅ Esse já entrou: nº 1. Não imprimi de novo.")
  expect(await snap(image(), at(121))).toMatch(/^✅ Nº 2\. .*2 Pizza/)
  reads(raw({ ...full, items: [{ name: "Frango" }], address: { ...address, number: "116" } }, ""))
  expect(await snap(image(), at(122))).toMatch(/^✅ Nº 3\. .*1 Frango/)
})

test("impressão direta desligada: segura para conferir", async () => {
  await prisma.storeSetting.update({ where: { id: 1 }, data: { snapAutoLaunch: false } })
  expect(await snap()).toBe("❌ NÃO IMPRIMIU. Maria: confira na Fila. 2 Pizza. Rua Sete de Setembro, 115. Pix. R$ 34,00.")
  expect(await orders()).toHaveLength(0)
  expect(await rows()).toMatchObject([{ status: "HELD", missing: [] }])
})

test("IA fora do ar: fica marcado como não lido, e a mesma imagem funciona depois", async () => {
  const img = image()
  understandSnap.mockReset()
  understandSnap.mockRejectedValue(new VoiceUpstreamError("busy", "Gemini 503"))
  expect(await snap(img)).toBe("❌ NÃO IMPRIMIU. Não deu certo: lance pelo painel.")
  expect(await statuses()).toEqual(["FAILED"])
  expect(await orders()).toHaveLength(0)

  reads(raw(full))
  expect(await snap(img, at(1))).toMatch(/^✅ Nº 1/)
  expect(await statuses()).toEqual(["LAUNCHED"])
})

test("se o pedido não puder ser criado, avisa e não fica pendurado", async () => {
  vi.mocked(createOrder).mockRejectedValueOnce(new Error("sem banco para a Maria"))
  expect(await snap()).toBe("❌ NÃO IMPRIMIU. Não deu certo: lance pelo painel.")
  expect(await statuses()).toEqual(["FAILED"])
  expect(JSON.stringify(logs)).not.toContain("Maria")
})

test("o pedido que já entrou não vira 'não deu certo' se algo falhar depois", async () => {
  await station()
  vi.spyOn(prisma.printStation, "findFirst").mockRejectedValue(new Error("caiu"))
  expect(await snap()).toMatch(/^✅ Nº 1 · Maria/)
  expect(await statuses()).toEqual(["LAUNCHED"])
  vi.restoreAllMocks()
})

test("o log não tem nome, rua nem sabor", async () => {
  await snap()
  reads(raw(noNumber, "Joana"))
  await snap()
  expect(logs.length).toBeGreaterThan(0)
  expect(JSON.stringify(logs)).not.toMatch(/Maria|Joana|Sete de Setembro|Pizza/i)
})
