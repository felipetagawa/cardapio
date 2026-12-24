import { randomBytes } from "node:crypto"
import prisma from "@/lib/prisma"
import { hashToken } from "@/lib/printing/station"

// A chave que o atalho do iPhone manda junto com o print. Uma por aparelho liberado: criar outra
// derruba a anterior, e remover o aparelho corta na hora. Só o hash fica no banco.

/** Devolve o texto da chave, a única vez que ele existe fora do iPhone. */
export async function createShortcutKey(deviceId: string, now = new Date()): Promise<string> {
  const key = randomBytes(32).toString("base64url")
  await prisma.$transaction([
    prisma.shortcutKey.updateMany({ where: { deviceId, revokedAt: null }, data: { revokedAt: now } }),
    prisma.shortcutKey.create({ data: { deviceId, tokenHash: hashToken(key), createdAt: now } }),
  ])
  return key
}

/** false quando o aparelho não tinha chave valendo. */
export async function revokeShortcutKey(deviceId: string, now = new Date()): Promise<boolean> {
  const { count } = await prisma.shortcutKey.updateMany({ where: { deviceId, revokedAt: null }, data: { revokedAt: now } })
  return count > 0
}

/** O cabeçalho "Bearer <chave>" → o aparelho, ou null se a chave ou o aparelho não valem mais. */
export async function authenticateShortcut(authorization: string | null, now = new Date()): Promise<{ deviceId: string } | null> {
  const match = /^Bearer\s+(\S+)\s*$/.exec(authorization ?? "")
  if (!match) return null
  const key = await prisma.shortcutKey.findUnique({
    where: { tokenHash: hashToken(match[1]) },
    include: { device: { select: { revokedAt: true } } },
  })
  if (!key || key.revokedAt || key.device.revokedAt) return null
  await prisma.shortcutKey.update({ where: { id: key.id }, data: { lastUsedAt: now } })
  return { deviceId: key.deviceId }
}
