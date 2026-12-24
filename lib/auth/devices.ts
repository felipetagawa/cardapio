import { randomInt } from "node:crypto"
import type { Device } from "@prisma/client"
import prisma, { TX_OPTIONS } from "@/lib/prisma"
import {
  MAX_CODE_ATTEMPTS,
  afterWrongPassword,
  codeExpiresAt,
  codeUsable,
  generateCode,
  passwordLockMinutesLeft,
  passwordLoginOpen,
  shouldTouchLastSeen,
} from "./deviceRules"
import { hashDeviceCode, passwordMatches, sameText } from "./session"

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

/** `shortcut`: o aparelho tem uma chave do atalho do iPhone valendo. */
export async function listActiveDevices() {
  const devices = await prisma.device.findMany({
    where: { revokedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, createdAt: true, lastSeenAt: true, shortcutKeys: { where: { revokedAt: null }, select: { id: true } } },
  })
  return devices.map(({ shortcutKeys, ...d }) => ({ ...d, shortcut: shortcutKeys.length > 0 }))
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

// Conferências de código e de senha rodam uma por vez: cada uma segura a linha (do código ou da
// configuração) até contar o erro. Assim pedidos chegando juntos não passam do limite de tentativas.
// A espera de 1 s depois de um erro fica fora daqui (na rota), para nunca dormir segurando a linha.

/**
 * Troca um código pelo aparelho novo. Trava o código que está valendo (achado por "não usado e
 * com tentativas abaixo do limite", nunca pelo hash), confere, e na mesma transação conta o erro
 * ou marca como usado e cria o aparelho. Dois celulares com o mesmo código: um só entra.
 * Com 5 erros o código deixa de valer.
 */
export async function redeemDeviceCode(code: string, secret: string, now = new Date()): Promise<Device | null> {
  const codeHash = await hashDeviceCode(code, secret)
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM "DeviceCode"
      WHERE "usedAt" IS NULL AND "failedAttempts" < ${MAX_CODE_ATTEMPTS}
      ORDER BY "id" DESC LIMIT 1
      FOR UPDATE`
    if (locked.length === 0) return null
    const pending = await tx.deviceCode.findUniqueOrThrow({ where: { id: locked[0].id } })
    if (!codeUsable(pending, now)) return null
    if (!sameText(pending.codeHash, codeHash)) {
      await tx.deviceCode.update({ where: { id: pending.id }, data: { failedAttempts: { increment: 1 } } })
      return null
    }
    await tx.deviceCode.update({ where: { id: pending.id }, data: { usedAt: now } })
    return tx.device.create({ data: { name: pending.deviceName, createdAt: now, lastSeenAt: now } })
  }, TX_OPTIONS)
}

export type PasswordLoginResult =
  | { ok: true; device: Device }
  | { ok: false; reason: "closed" }
  | { ok: false; reason: "locked"; minutes: number }
  | { ok: false; reason: "wrong"; lockedNow: boolean }

/** Senha do painel: só quando o caminho está aberto e a senha não está bloqueada. */
export async function loginWithPassword(password: string, deviceName: string, expected: string, secret: string, now = new Date()): Promise<PasswordLoginResult> {
  // A linha de configuração precisa existir para ser travada.
  await prisma.$executeRaw`INSERT INTO "StoreSetting" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING`
  return prisma.$transaction(async (tx): Promise<PasswordLoginResult> => {
    await tx.$queryRaw`SELECT "id" FROM "StoreSetting" WHERE "id" = 1 FOR UPDATE`

    const activeDevices = await tx.device.count({ where: { revokedAt: null } })
    if (!passwordLoginOpen(activeDevices, process.env.ALLOW_PASSWORD_LOGIN)) return { ok: false, reason: "closed" }

    const setting = await tx.storeSetting.findUniqueOrThrow({ where: { id: 1 } })
    const minutes = passwordLockMinutesLeft(setting.loginLockedUntil, now)
    if (minutes > 0) return { ok: false, reason: "locked", minutes }

    if (!(await passwordMatches(password, expected, secret))) {
      const next = afterWrongPassword(setting.loginFailures + 1, now)
      await tx.storeSetting.update({ where: { id: 1 }, data: next })
      return { ok: false, reason: "wrong", lockedNow: next.loginLockedUntil !== null }
    }

    const device = await tx.device.create({ data: { name: deviceName, createdAt: now, lastSeenAt: now } })
    await tx.storeSetting.update({ where: { id: 1 }, data: { loginFailures: 0, loginLockedUntil: null } })
    return { ok: true, device }
  }, TX_OPTIONS)
}
