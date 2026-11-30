import { randomInt } from "node:crypto"
import type { Device } from "@prisma/client"
import prisma from "@/lib/prisma"
import {
  MAX_CODE_ATTEMPTS,
  afterWrongPassword,
  codeExpiresAt,
  generateCode,
  passwordLockMinutesLeft,
  passwordLoginOpen,
  shouldTouchLastSeen,
} from "./deviceRules"
import { hashDeviceCode, passwordMatches } from "./session"

// Aparelhos liberados para o painel, no banco. As regras puras ficam em deviceRules.ts.

export async function countActiveDevices(): Promise<number> {
  return prisma.device.count({ where: { revokedAt: null } })
}

export async function isPasswordLoginOpen(): Promise<boolean> {
  return passwordLoginOpen(await countActiveDevices(), process.env.ALLOW_PASSWORD_LOGIN)
}

/** O aparelho do cookie, se ainda estiver liberado. Grava o último uso de vez em quando. */
export async function findActiveDevice(deviceId: string, now = new Date()): Promise<Device | null> {
  const device = await prisma.device.findUnique({ where: { id: deviceId } })
  if (!device || device.revokedAt) return null
  if (shouldTouchLastSeen(device.lastSeenAt, now)) {
    await prisma.device.updateMany({ where: { id: deviceId, revokedAt: null }, data: { lastSeenAt: now } })
  }
  return device
}

export async function listActiveDevices() {
  return prisma.device.findMany({
    where: { revokedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, createdAt: true, lastSeenAt: true },
  })
}

/** false quando o aparelho não existe ou já tinha sido removido. */
export async function revokeDevice(deviceId: string, now = new Date()): Promise<boolean> {
  const { count } = await prisma.device.updateMany({ where: { id: deviceId, revokedAt: null }, data: { revokedAt: now } })
  return count === 1
}

/**
 * Gera um código novo para liberar um celular. Vale um código por vez: o anterior que ainda
 * não foi usado deixa de valer, assim só existe um código para alguém tentar adivinhar.
 */
export async function createDeviceCode(deviceName: string, createdByDeviceId: string, secret: string, now = new Date()) {
  const code = generateCode(randomInt)
  const expiresAt = codeExpiresAt(now)
  await prisma.$transaction([
    prisma.deviceCode.updateMany({ where: { usedAt: null, expiresAt: { gt: now } }, data: { expiresAt: now } }),
    prisma.deviceCode.create({
      data: { codeHash: await hashDeviceCode(code, secret), deviceName, expiresAt, createdByDeviceId, createdAt: now },
    }),
  ])
  return { code, expiresAt }
}

const PENDING = (now: Date) => ({ usedAt: null, expiresAt: { gt: now }, failedAttempts: { lt: MAX_CODE_ATTEMPTS } })

/**
 * Troca um código pelo aparelho novo. Dois celulares com o mesmo código: o UPDATE condicional
 * (só se ainda não foi usado) deixa passar um só; o outro vê o código já usado.
 * Código errado conta um erro no código que está valendo; com 5 erros ele deixa de valer.
 */
export async function redeemDeviceCode(code: string, secret: string, now = new Date()): Promise<Device | null> {
  const codeHash = await hashDeviceCode(code, secret)
  const device = await prisma.$transaction(async (tx) => {
    const pending = await tx.deviceCode.findFirst({ where: { codeHash, ...PENDING(now) } })
    if (!pending) return null
    const claimed = await tx.deviceCode.updateMany({ where: { id: pending.id, ...PENDING(now) }, data: { usedAt: now } })
    if (claimed.count !== 1) return null
    return tx.device.create({ data: { name: pending.deviceName, createdAt: now, lastSeenAt: now } })
  })
  if (!device) {
    await prisma.deviceCode.updateMany({ where: PENDING(now), data: { failedAttempts: { increment: 1 } } })
  }
  return device
}

export type PasswordLoginResult =
  | { ok: true; device: Device }
  | { ok: false; reason: "closed" }
  | { ok: false; reason: "locked"; minutes: number }
  | { ok: false; reason: "wrong"; lockedNow: boolean }

/** Senha do painel: só quando o caminho está aberto e a senha não está bloqueada. */
export async function loginWithPassword(password: string, deviceName: string, expected: string, secret: string, now = new Date()): Promise<PasswordLoginResult> {
  if (!(await isPasswordLoginOpen())) return { ok: false, reason: "closed" }

  const setting = await prisma.storeSetting.findUnique({ where: { id: 1 } })
  const minutes = passwordLockMinutesLeft(setting?.loginLockedUntil ?? null, now)
  if (minutes > 0) return { ok: false, reason: "locked", minutes }

  if (!(await passwordMatches(password, expected, secret))) {
    const counted = await prisma.storeSetting.upsert({
      where: { id: 1 },
      create: { id: 1, loginFailures: 1 },
      update: { loginFailures: { increment: 1 } },
    })
    const next = afterWrongPassword(counted.loginFailures, now)
    if (next.loginLockedUntil) await prisma.storeSetting.update({ where: { id: 1 }, data: next })
    return { ok: false, reason: "wrong", lockedNow: next.loginLockedUntil !== null }
  }

  const [device] = await prisma.$transaction([
    prisma.device.create({ data: { name: deviceName, createdAt: now, lastSeenAt: now } }),
    prisma.storeSetting.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: { loginFailures: 0, loginLockedUntil: null },
    }),
  ])
  return { ok: true, device }
}
