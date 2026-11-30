import { execSync } from "node:child_process"
import { PrismaClient } from "@prisma/client"
import { seedCatalog } from "../../prisma/seedCatalog"

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:password@localhost:5432/cardapio_test"
  const dbName = new URL(url).pathname.replace(/^\//, "")
  if (!dbName.endsWith("_test")) {
    throw new Error(`TEST_DATABASE_URL deve apontar para um banco que termina em "_test" (recebido: "${dbName}")`)
  }
  const env = { ...process.env, DATABASE_URL: url, DIRECT_URL: url }
  execSync("npx prisma db push --force-reset --skip-generate", { env, stdio: "inherit" })
  const prisma = new PrismaClient({ datasources: { db: { url } } })
  try {
    await seedCatalog(prisma)
  } finally {
    await prisma.$disconnect()
  }
}
