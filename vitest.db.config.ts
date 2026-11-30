import { defineConfig } from "vitest/config"
import path from "node:path"

const testDbUrl = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:password@localhost:5432/cardapio_test"

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname) },
  },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    globalSetup: "tests/integration/globalSetup.ts",
    env: {
      DATABASE_URL: testDbUrl,
      DIRECT_URL: testDbUrl,
      ADMIN_PASSWORD: "teste123",
      SESSION_SECRET: "s".repeat(32),
    },
  },
})
