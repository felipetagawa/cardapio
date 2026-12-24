import { defineConfig } from "vitest/config"
import path from "node:path"

// Mede a leitura dos prints do atalho com o Gemini de verdade (custa centavos). Só com GEMINI_API_KEY
// no ambiente, em .env.local ou em .env, e PRINTS_DIR apontando para as imagens. Não usa banco.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "../..") } },
  test: {
    root: path.resolve(__dirname, "../.."),
    include: ["tools/atalho/**/*.real.test.ts"],
    environment: "node",
    testTimeout: 600_000,
  },
})
