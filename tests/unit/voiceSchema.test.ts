import { afterEach, expect, test, vi } from "vitest"
import { DEFAULT_VOICE_MODEL, voiceModel } from "@/lib/voice/gemini"
import { buildVoicePrompt } from "@/lib/voice/prompt"
import { VOICE_JSON_SCHEMA, VOICE_PROPERTY_ORDER } from "@/lib/voice/schema"

afterEach(() => vi.unstubAllEnvs())

test("transcript é o primeiro campo da resposta, na ordem pedida ao Gemini", () => {
  expect(VOICE_JSON_SCHEMA.propertyOrdering[0]).toBe("transcript")
  expect(Object.keys(VOICE_JSON_SCHEMA.properties)[0]).toBe("transcript")
  // A ordem cobre todos os campos, sem sobrar nem faltar.
  expect([...VOICE_JSON_SCHEMA.propertyOrdering].sort()).toEqual(Object.keys(VOICE_JSON_SCHEMA.properties).sort())
  expect([...VOICE_PROPERTY_ORDER]).toEqual([...VOICE_JSON_SCHEMA.propertyOrdering])
  // Nos itens, o que foi ouvido vem antes do id.
  expect(VOICE_JSON_SCHEMA.properties.items.items.propertyOrdering[0]).toBe("heard")
})

test("a instrução pede o áudio inteiro, com pagamento e nome no fim, antes do resto", () => {
  const prompt = buildVoicePrompt({ products: [], extras: [] })
  const first = prompt.indexOf("PRIMEIRO escute o áudio inteiro")
  expect(first).toBeGreaterThan(-1)
  expect(first).toBeLessThan(prompt.indexOf("Regras:"))
  expect(prompt).toMatch(/Pagamento .* nome do cliente .* NO FIM/)
})

test("modelo: o padrão, ou o de GEMINI_VOICE_MODEL", () => {
  vi.stubEnv("GEMINI_VOICE_MODEL", "")
  expect(voiceModel()).toBe(DEFAULT_VOICE_MODEL)
  expect(DEFAULT_VOICE_MODEL).toBe("gemini-3.5-flash-lite")
  vi.stubEnv("GEMINI_VOICE_MODEL", " gemini-3.6-flash ")
  expect(voiceModel()).toBe("gemini-3.6-flash")
})

test("quantidade: 'um/uma' é 1 e tamanho não é quantidade", () => {
  const prompt = buildVoicePrompt({ products: [], extras: [] })
  expect(prompt).toMatch(/'um' ou 'uma' = 1/)
  expect(prompt).toMatch(/tamanho, não quantidade/)
})

test("modo de um sabor: pede só o sabor, sem endereço nem pagamento", () => {
  const prompt = buildVoicePrompt({ products: [{ id: 7, name: "Calabresa" } as never], extras: [] }, "item")
  expect(prompt).toMatch(/UM sabor/)
  expect(prompt).not.toMatch(/PRIMEIRO escute/)
  expect(prompt).toContain('"nome":"Calabresa"')
  expect(buildVoicePrompt({ products: [], extras: [] }, "order")).toBe(buildVoicePrompt({ products: [], extras: [] }))
})

test("modo print: conversa do WhatsApp, balões da loja não são pedido, nome do contato, mesmas regras", () => {
  const prompt = buildVoicePrompt({ products: [], extras: [] }, "print")
  expect(prompt).toMatch(/WhatsApp/)
  expect(prompt).toMatch(/balões à direita/)
  expect(prompt).toMatch(/nome do contato no topo/)
  expect(prompt).toMatch(/'um' ou 'uma' = 1/)
  expect(prompt).not.toMatch(/O áudio é o atendente/)
})
