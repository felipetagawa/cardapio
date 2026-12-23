// Mede se a IA entende os pedidos escritos. Uso:
//   npx vitest run -c tools/whatsapp/vitest.config.ts
// Conversas reais (exportadas do WhatsApp, .txt), só para ler o resultado e conferir com os olhos:
//   CONVERSAS_DIR=~/Documents/conversas-pastelaria LOJA="Japa Pastel" npx vitest run -c tools/whatsapp/vitest.config.ts
// As reais têm dados de clientes: ficam FORA deste repositório, que é público.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, test } from "vitest"
import { understandChat, voiceModel } from "@/lib/voice/gemini"
import { toConversation } from "@/lib/whatsapp/messages"
import { checkChat } from "@/lib/whatsapp/read"
import { decide } from "@/lib/whatsapp/step"
import { seedCatalogFixture } from "@/tests/fixtures/seedCatalogFixture"
import { CHATS } from "@/tests/fixtures/whatsappChats"
import { mismatches, runChat, toMessages } from "@/tests/fixtures/whatsappRun"
import { parseExport } from "./exportada"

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
const dir = process.env.CONVERSAS_DIR

describe.skipIf(!apiKey)(`conversas de exemplo no ${voiceModel()}`, () => {
  test.concurrent.each(CHATS)("$name", async (chat) => {
    const { raw } = await understandChat(toConversation(toMessages(chat)), catalog, apiKey)
    expect(mismatches(runChat(chat, raw, catalog), chat.expected, catalog), JSON.stringify(raw)).toEqual([])
  })
})

const files = dir && existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".txt")) : []
describe.skipIf(!apiKey || files.length === 0)("conversas reais: conferir com os olhos", () => {
  for (const file of files) {
    test(file, async () => {
      const chats = parseExport(readFileSync(path.join(dir!, file), "utf8"), process.env.LOJA ?? "Japa Pastel")
      // Só os 3 pedidos mais recentes de cada conversa.
      for (const messages of chats.slice(-3)) {
        const conversation = toConversation(messages)
        const { raw } = await understandChat(conversation, catalog, apiKey)
        const step = decide(messages, checkChat(raw, catalog), { catalog, lastAddress: null, hasOrderToday: false, menuUrl: "(link do cardápio)" })
        console.log([`\n===== ${file}`, ...conversation.map((m) => `${m.de}: ${m.texto}`), `-----> ${step.kind}`, "text" in step ? step.text : "reason" in step ? step.reason : ""].join("\n"))
      }
    })
  }
})
