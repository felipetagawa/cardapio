import type { Metadata } from "next"
import { requireSessionPage } from "@/lib/auth/requireSession"
import { AdminShell } from "./AdminShell"

export const metadata: Metadata = {
  title: "Japa Pastel – Painel",
  manifest: "/painel.webmanifest",
  appleWebApp: { capable: true, title: "Japa Pastel", statusBarStyle: "black-translucent" },
  themeColor: "#0c0a09",
  // Sem repetir o favicon aqui, o app/favicon.ico apaga o ícone da tela de início.
  icons: { icon: "/favicon.ico", apple: "/icons/apple-touch-icon.png" },
  viewport: { width: "device-width", initialScale: 1, viewportFit: "cover" },
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Cada página que lê dados confere também (o layout não roda de novo numa navegação).
  await requireSessionPage("/admin")
  return <AdminShell>{children}</AdminShell>
}
