import { describe, expect, test } from "vitest"
import { checkSnap, contactKey } from "@/lib/shortcut/read"
import { buildVoicePrompt } from "@/lib/voice/prompt"
import { SNAP_JSON_SCHEMA } from "@/lib/voice/schema"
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
