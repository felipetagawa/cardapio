import { PrismaClient } from '@prisma/client'

const globalForPrisma = global as unknown as { prisma: PrismaClient }

export const prisma = globalForPrisma.prisma || new PrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

// Neon (plano grátis) pode levar alguns segundos para acordar: mais folga que o padrão do Prisma (2 s / 5 s).
export const TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 }

export default prisma
