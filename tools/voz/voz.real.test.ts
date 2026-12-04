// Uso:
//   sh tools/voz/gerar.sh
//   npx vitest run -c tools/voz/vitest.config.ts
// Sem GEMINI_API_KEY, o teste é pulado. Não grava nada no banco.
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, test } from "vitest"
import { loadCatalog } from "@/lib/catalog"
import prisma from "@/lib/prisma"
import { understandOrder } from "@/lib/voice/gemini"
import { validateVoiceOrder, type VoiceResult } from "@/lib/voice/validate"

// A chave pode estar em .env.local ou .env (vercel env pull); lida aqui sem imprimir.
function keyFromEnvFiles(): string {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue
    const line = readFileSync(file, "utf8").split("\n").find((l) => l.startsWith("GEMINI_API_KEY="))
    if (line) return line.slice("GEMINI_API_KEY=".length).trim().replace(/^"|"$/g, "")
  }
  return ""
}

const apiKey = keyFromEnvFiles()
const dir = path.resolve("tools/voz/audios")

const CASES: Record<string, (r: VoiceResult) => void> = {
  "entrega-normal": (r) => {
    expect.soft(r.items.map((i) => i.name)).toEqual(expect.arrayContaining(["Pizza", "Coca-Cola 2 L"]))
    expect.soft(r.address?.number).toBe("450")
    expect.soft([r.paymentMethod, r.changeFor, r.customerName]).toEqual(["DINHEIRO", 100, "Maria"])
  },
  camarao: (r) => {
    expect.soft(r.problems.some((p) => p.kind === "unknownItem" && /camar/i.test(p.heard))).toBe(true)
    expect.soft(r.items.map((i) => i.name)).toContain("Frango c/ Catupiry")
    expect.soft(r.paymentMethod).toBe("CARTAO")
  },
  unicornios: (r) => {
    expect.soft(r.address?.street).toMatch(/unic/i)
    expect.soft(r.items.map((i) => i.name)).toContain("Calabresa c/ Mussarela")
    expect.soft(r.paymentMethod).toBe("PIX")
  },
  "retirada-pix": (r) => {
    expect.soft([r.pickup, r.paymentMethod, r.paid, r.customerName]).toEqual([true, "PIX", true, "João"])
    expect.soft(r.items[0]).toMatchObject({ name: "Carne moída c/ Cheddar", quantity: 3 })
  },
  "nome-pagamento-fim": (r) => {
    expect.soft(r.items[0]).toMatchObject({ name: "Frango c/ Catupiry", quantity: 2 })
    expect.soft([r.paymentMethod, r.customerName]).toEqual(["CARTAO", "Carla"])
    expect.soft(r.transcript.toLowerCase()).toContain("carla")
  },
  "retirada-dinheiro-fim": (r) => {
    expect.soft([r.pickup, r.paymentMethod, r.changeFor, r.customerName]).toEqual([true, "DINHEIRO", 50, "Pedro"])
    expect.soft(r.items.find((i) => i.name === "Pizza")?.removals.map((x) => x.toLowerCase())).toEqual(["tomate"])
  },
  "sem-tomate-troco": (r) => {
    expect.soft(r.items.find((i) => i.name === "Especial Pizza")?.removals.map((x) => x.toLowerCase())).toEqual(
      expect.arrayContaining(["tomate", "cebola"])
    )
    expect.soft([r.paymentMethod, r.changeFor]).toEqual(["DINHEIRO", 50])
  },
}

describe.skipIf(!apiKey)("pedido por voz no Gemini de verdade", () => {
  for (const [name, check] of Object.entries(CASES)) {
    test(name, async () => {
      const file = path.join(dir, `${name}.m4a`)
      expect(existsSync(file), `rode antes: sh tools/voz/gerar.sh (${file})`).toBe(true)
      const catalog = await loadCatalog()
      const started = Date.now()
      const { raw, usage } = await understandOrder(readFileSync(file), "audio/mp4", catalog, apiKey)
      const result = validateVoiceOrder(raw, catalog)
      console.log(`\n[${name}] ${Date.now() - started} ms · tokens ${usage.promptTokens}+${usage.outputTokens}`)
      console.log(JSON.stringify({ transcript: result.transcript, items: result.items, problems: result.problems, address: result.address, pickup: result.pickup, paymentMethod: result.paymentMethod, changeFor: result.changeFor, paid: result.paid }, null, 1))
      check(result)
    })
  }
  test.sequential("desconecta", async () => {
    await prisma.$disconnect()
  })
})
