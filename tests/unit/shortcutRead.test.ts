import { describe, expect, test } from "vitest"
import { checkSnap, contactKey, sameTalk } from "@/lib/shortcut/read"
import { buildVoicePrompt } from "@/lib/voice/prompt"
import { CHAT_JSON_SCHEMA, SNAP_JSON_SCHEMA, VOICE_JSON_SCHEMA } from "@/lib/voice/schema"
import { VoiceOutputError } from "@/lib/voice/validate"
import { seedCatalogFixture } from "../fixtures/seedCatalogFixture"
import { voiceCatalog } from "../fixtures/voiceCatalog"
import { toRaw } from "../fixtures/whatsappRun"

const catalog = await seedCatalogFixture()

test("contato: telefone, nome e vazio", () => {
  expect(contactKey("+55 17 99999-0000")).toBe("tel:5517999990000")
  // O iPhone mostra o número com marcas invisíveis de direção e hífen que não quebra.
  expect(contactKey("\u200e+55\u00a017\u00a099999\u20110000\u200e")).toBe("tel:5517999990000")
  expect(contactKey("(17) 99999-0000")).toBe("tel:5517999990000")
  expect(contactKey("María  Silva 🌸")).toBe(contactKey("maria silva"))
  expect(contactKey("Ana 2024")).toMatch(/^nome:/) // número no nome não é telefone
  expect([contactKey(""), contactKey("🌸"), contactKey(null)]).toEqual([null, null, null])
})

test.each([
  ["cliente: Boa noite\ncliente: 2 de queijo", "cliente: 2 de queijo\ncliente: Rua X 1", true],
  ["cliente: 2 de queijo", "cliente: 3 de frango\ncliente: Rua X 1", false],
  // Cumprimento, pagamento e pergunta da loja todo mundo tem.
  ["cliente: Boa noite!\nloja: Qual o endereço?\ncliente: Pix\ncliente: 2 de queijo", "cliente: boa noite\nloja: Qual o endereço?\ncliente: pix\ncliente: 115", false],
  // Só áudio: vale se o print novo ainda mostra tudo.
  ["cliente: oi\ncliente: [áudio]", "cliente: oi\ncliente: [áudio]\nloja: Fechado: 2 pizza", true],
  ["cliente: [áudio]", "cliente: 2 pizza", false],
  ["", "cliente: 2 pizza", false],
  ["2 de queijo", "2 de queijo\nRua X 1", true],
])("mesma conversa? %j e %j: %s", (previous, current, same) => {
  expect(sameTalk(previous, current)).toBe(same)
})

describe("leitura do print", () => {
  test("confere como a conversa: 'uma coca' sem tamanho vira dúvida", () => {
    const raw = toRaw({ items: [{ name: "Coca-Cola 2 L", heard: "uma coca" }] }, catalog) as object
    const r = checkSnap({ ...raw, transcript: "uma coca", contactTitle: "Maria" }, catalog)
    expect(r.contactTitle).toBe("Maria")
    expect(r.transcript).toBe("uma coca")
    expect(r.chat.unclear[0]).toMatchObject({ kind: "TAMANHO" })
  })

  test("sem título e sem texto vêm vazios; resposta fora do formato é erro", () => {
    const r = checkSnap({ ...(toRaw({}, catalog) as object), transcript: "  ", contactTitle: " " }, catalog)
    expect([r.contactTitle, r.transcript]).toEqual([null, ""])
    expect(() => checkSnap("texto", catalog)).toThrow(VoiceOutputError)
  })

  test("o esquema pede a transcrição e o contato primeiro", () => {
    expect(SNAP_JSON_SCHEMA.propertyOrdering.slice(0, 2)).toEqual(["transcript", "contactTitle"])
    expect(SNAP_JSON_SCHEMA.required).toEqual(expect.arrayContaining(["transcript", "contactTitle", "intent", "items"]))
  })

  test("o esquema do atalho pede o que não deu para ler e o começo cortado; os outros não", () => {
    expect(SNAP_JSON_SCHEMA.properties.unread.enum).toEqual(["NENHUM", "AUDIO", "FOTO"])
    expect(SNAP_JSON_SCHEMA.properties.cutStart.type).toBe("boolean")
    expect(SNAP_JSON_SCHEMA.required).toEqual(expect.arrayContaining(["unread", "cutStart"]))
    expect(SNAP_JSON_SCHEMA.propertyOrdering).toEqual(expect.arrayContaining(["unread", "cutStart"]))
    for (const schema of [VOICE_JSON_SCHEMA, CHAT_JSON_SCHEMA]) expect(Object.keys(schema.properties)).not.toContain("unread")
  })

  test("mídia e começo cortado vêm na leitura; ausente ou estranho em unread fica sem valor", () => {
    const raw = toRaw({}, catalog) as object
    expect(checkSnap({ ...raw, unread: "AUDIO", cutStart: true }, catalog)).toMatchObject({ unread: "AUDIO", cutStart: true })
    expect(checkSnap({ ...raw, unread: "NENHUM", cutStart: false }, catalog)).toMatchObject({ unread: "NENHUM", cutStart: false })
    for (const unread of [undefined, "VIDEO", 1]) expect(checkSnap({ ...raw, unread }, catalog).unread).toBeNull()
  })

  test("o prompt explica a mídia, o começo cortado e a ordem dos dois prints", () => {
    const p = buildVoicePrompt(catalog, "snap")
    for (const s of ["'unread'", "'cutStart'", "cliente: [áudio]", "cliente: [foto]", "comprovante", "figurinha", "anterior ou posterior", "mensagens repetidas"]) expect(p).toContain(s)
    expect(p).not.toContain("tirado antes")
  })

  test("prompt do atalho", () => {
    const p = buildVoicePrompt(catalog, "snap")
    for (const s of ["última etiqueta de data", "lista de conversas", "Fechado:", "contactTitle", "'unclear'", "'Hoje'", "TEXTO ANTERIOR"]) expect(p).toContain(s)
    // O resumo da loja manda no pedido: a regra da conversa em texto, que o ignora, não vale aqui.
    expect(p).not.toContain("Mensagens da loja não são pedido")
  })
})

test("os prompts que já existem não mudam", () => {
  for (const m of ["order", "item", "print", "chat"] as const) expect(buildVoicePrompt(voiceCatalog, m)).toMatchSnapshot()
})
