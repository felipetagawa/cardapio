import type { Metadata } from "next"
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

// O layout não consulta o banco: se consultasse, o iPhone ficaria em branco até a função e o
// Neon acordarem (vários segundos depois de um tempo parado). Assim a Fila, a Saída e os
// Acréscimos saem prontos da CDN na hora. Quem protege é: o middleware (cookie assinado e no
// prazo), cada página que lê dados no servidor (requireSessionPage) e cada rota /api/admin
// (rejectWithoutSession). Um aparelho removido vê a casca vazia e a primeira consulta da fila
// (401) o manda para o /login.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>
}
