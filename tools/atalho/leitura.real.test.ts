// Mede se a leitura do print acerta. Cada nome.jpg em PRINTS_DIR tem um nome.json com o gabarito:
//   { "decision": "launch" | "hold" | "nothing", "items": [{ "name", "quantity", "removals"?, "extras"? }],
//     "address": "Rua X, 115" | null, "paymentMethod": "PIX" | "DINHEIRO" | "CARTAO" | null, "previous"?: "..." }
// Prints inventados:
//   node tools/atalho/inventados/gerar.mjs
//   VEZES=3 GEMINI_VOICE_MODEL=gemini-3.6-flash PRINTS_DIR=tools/atalho/inventados/saida npx vitest run -c tools/atalho/vitest.config.ts
// Prints reais têm dados de clientes: ficam FORA deste repositório, que é público. O resultado mostra
// só o nome do arquivo, o que não bateu, os tokens e o tempo: nunca o conteúdo.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, test } from "vitest"
import { decideSnap, type SnapDecision } from "@/lib/shortcut/decide"
import { checkSnap } from "@/lib/shortcut/read"
import { understandSnap, voiceModel, VoiceUpstreamError } from "@/lib/voice/gemini"
import { normalizeName } from "@/lib/voice/fuzzy"
import { seedCatalogFixture } from "@/tests/fixtures/seedCatalogFixture"

type Item = { name: string; quantity: number; removals?: string[]; extras?: string[] }
type Answer = { decision: SnapDecision["kind"]; items: Item[]; address: string | null; paymentMethod: string | null; previous?: string }

// A chave pode estar em .env.local ou .env (vercel env pull); lida aqui sem imprimir.
function apiKeyFromEnv(): string {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue
    const line = readFileSync(file, "utf8").split("\n").find((l) => l.startsWith("GEMINI_API_KEY="))
    if (line) return line.slice("GEMINI_API_KEY=".length).trim().replace(/^"|"$/g, "")
  }
  return ""
}

const apiKey = apiKeyFromEnv()
const catalog = await seedCatalogFixture()
const dir = process.env.PRINTS_DIR
const images = dir && existsSync(dir) ? readdirSync(dir).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort() : []
const times = Number(process.env.VEZES ?? 1)

const itemKeys = (items: Item[]) => {
  const count = new Map<string, number>()
  for (const i of items) {
    const key = [normalizeName(i.name), ...(i.extras ?? []).map((e) => `+${normalizeName(e)}`).sort(), ...(i.removals ?? []).map((r) => `-${normalizeName(r)}`).sort()].join(" ")
    count.set(key, (count.get(key) ?? 0) + i.quantity)
  }
  return JSON.stringify(Array.from(count).sort())
}

/** O que sairia no cupom e não bate com o gabarito. */
function wrong(got: Extract<SnapDecision, { kind: "launch" }>, want: Answer): string[] {
  const items = got.order.items.map((i) => ({ name: i.name, quantity: i.quantity, removals: i.removals, extras: i.extraIds.flatMap((id) => catalog.extras.find((e) => e.id === id)?.name ?? []) }))
  return [
    itemKeys(items) === itemKeys(want.items) ? null : "itens",
    normalizeName(got.order.address ?? "") === normalizeName(want.address ?? "") ? null : "endereço",
    got.order.pickup === (want.address === null) ? null : "retirada",
    got.order.paymentMethod === want.paymentMethod ? null : "pagamento",
  ].filter((x): x is string => x !== null)
}

async function read(file: string, previous: string | null) {
  const image = { data: readFileSync(path.join(dir!, file)), mimeType: file.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg" }
  for (let attempt = 1; ; attempt++) {
    const started = Date.now()
    try {
      const { raw, usage } = await understandSnap(image, previous, catalog, apiKey)
      return { snap: checkSnap(raw, catalog), usage, ms: Date.now() - started }
    } catch (e) {
      // A chave grátis tem limite por minuto: espera e tenta de novo.
      if (!(e instanceof VoiceUpstreamError) || e.code === "failed" || attempt === 6) throw e
      await new Promise((resolve) => setTimeout(resolve, 20_000))
    }
  }
}

describe.skipIf(!apiKey || images.length === 0)(`prints no ${voiceModel()}`, () => {
  test("nenhum pedido errado sai como completo", async () => {
    const total = { reads: 0, right: 0, doubts: 0, input: 0, output: 0, ms: 0, slowest: 0 }
    const dangerous: string[] = []
    const lost: string[] = []
    for (let round = 1; round <= times; round++) {
      for (const file of images) {
        const want = JSON.parse(readFileSync(path.join(dir!, file.replace(/\.[^.]+$/, ".json")), "utf8")) as Answer
        const { snap, usage, ms } = await read(file, want.previous ?? null)
        const got = decideSnap(snap, catalog)
        let result = "certo"
        if (got.kind === "launch") {
          const diff = want.decision === "launch" ? wrong(got, want) : ["não era para lançar"]
          if (diff.length > 0) {
            result = `ERRADO (${diff.join(", ")})`
            dangerous.push(`${file} (vez ${round}): ${diff.join(", ")}`)
          }
        } else if (want.decision === "launch") {
          result = "dúvida a mais"
          total.doubts++
        } else if (want.decision === "hold" && got.kind === "nothing") {
          // Não imprime nada errado, mas o pedido some: não fica na faixa.
          result = "SUMIU (devia segurar)"
          lost.push(`${file} (vez ${round})`)
        }
        if (result === "certo") total.right++
        total.reads++
        total.input += usage.promptTokens
        total.output += usage.outputTokens
        total.ms += ms
        total.slowest = Math.max(total.slowest, ms)
        console.log(`${file}: ${result} | ${usage.promptTokens} + ${usage.outputTokens} tokens | ${ms} ms`)
      }
    }
    console.log(
      `${total.reads} leituras: ${total.right} certas, ${total.doubts} com dúvida a mais, ${dangerous.length} erradas, ${lost.length} sumidas | ` +
        `média ${Math.round(total.input / total.reads)} + ${Math.round(total.output / total.reads)} tokens, ${Math.round(total.ms / total.reads)} ms (pior ${total.slowest} ms)`,
    )
    expect(dangerous).toEqual([])
  })
})
