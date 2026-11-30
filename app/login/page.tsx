import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { currentDevice } from "@/lib/auth/requireSession"
import { countActiveDevices } from "@/lib/auth/devices"
import { passwordLoginOpen } from "@/lib/auth/deviceRules"
import { safeNextPath } from "@/lib/auth/safeNext"
import { LoginForm } from "./LoginForm"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Japa Pastel – Painel",
  themeColor: "#0c0a09",
  viewport: { width: "device-width", initialScale: 1, viewportFit: "cover" },
}

export default async function LoginPage({ searchParams }: { searchParams: { next?: string | string[] } }) {
  const next = typeof searchParams.next === "string" ? searchParams.next : null
  // Aparelho já liberado não tem o que fazer aqui.
  if (await currentDevice({ renew: false })) redirect(safeNextPath(next, "http://painel.local"))

  const activeDevices = await countActiveDevices()
  return <LoginForm passwordOpen={passwordLoginOpen(activeDevices, process.env.ALLOW_PASSWORD_LOGIN)} firstDevice={activeDevices === 0} />
}
