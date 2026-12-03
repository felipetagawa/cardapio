import { defineConfig } from "vitest/config"
import path from "node:path"

// Roda os áudios de tools/voz/audios no Gemini de verdade. Só com GEMINI_API_KEY no ambiente,
// em .env.local ou em .env (vercel env pull). Banco: o local do .env, só para ler o cardápio.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "../..") } },
  test: {
    root: path.resolve(__dirname, "../.."),
    include: ["tools/voz/**/*.real.test.ts"],
    environment: "node",
    testTimeout: 60_000,
  },
})
