import { defineConfig } from "vitest/config"
import path from "node:path"

// Mede a leitura das conversas com o Gemini de verdade (custa centavos). Só com GEMINI_API_KEY no
// ambiente, em .env.local ou em .env. Não usa banco: o cardápio é o de prisma/seedCatalog.ts.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "../..") } },
  test: {
    root: path.resolve(__dirname, "../.."),
    include: ["tools/whatsapp/**/*.real.test.ts"],
    environment: "node",
    testTimeout: 200_000,
    maxConcurrency: 5,
  },
})
