"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { Bike, History, ListOrdered, Menu, MessageCircle, Plus, Volume2, WifiOff, X } from "lucide-react"
import { PrinterBanner } from "./PrinterBanner"
import { QueueProvider, useQueue } from "./QueueProvider"
import { isAudioReady, unlockAudio } from "./chime"

const TABS = [
  { href: "/admin", label: "Fila", icon: ListOrdered, match: (p: string) => p === "/admin" },
  { href: "/admin/pedido/novo", label: "Novo", icon: Plus, match: (p: string) => p.startsWith("/admin/pedido") },
  { href: "/admin/saida", label: "Saída", icon: Bike, match: (p: string) => p.startsWith("/admin/saida") },
  { href: "/admin/historico", label: "Histórico", icon: History, match: (p: string) => p.startsWith("/admin/historico") },
]
// Com o WhatsApp ligado, Conversas fica no lugar do Histórico, que vai para o "Mais".
const CHATS_TAB = { href: "/admin/conversas", label: "Conversas", icon: MessageCircle, match: (p: string) => p.startsWith("/admin/conversas") }
const HISTORY_LINK = { href: "/admin/historico", label: "Histórico" }

const MORE_LINKS = [
  { href: "/admin/products", label: "Produtos" },
  { href: "/admin/categories", label: "Categorias" },
  { href: "/admin/extras", label: "Acréscimos" },
  { href: "/admin/impressora", label: "Impressora" },
  { href: "/admin/aparelhos", label: "Aparelhos" },
]

// Aviso que uma tela deixa para a Fila mostrar ("Pedido #23 na fila · Desfazer"). Fica no estado
// do painel, e não na URL, para não voltar a aparecer quando a página recarrega.
export type Notice = { key: number; message: string; undoOrderId: number | null; expiresAt: number }
const NOTICE_MS = 10_000

type NoticeState = {
  notice: Notice | null
  showNotice(message: string, undoOrderId: number | null): void
  clearNotice(): void
}
const NoticeContext = createContext<NoticeState | null>(null)

export function useNotice(): NoticeState {
  const value = useContext(NoticeContext)
  if (!value) throw new Error("useNotice precisa estar dentro do AdminShell")
  return value
}

function NoticeProvider({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null)
  const showNotice = useCallback((message: string, undoOrderId: number | null) => {
    const now = Date.now()
    setNotice({ key: now, message, undoOrderId, expiresAt: now + NOTICE_MS })
  }, [])
  const clearNotice = useCallback(() => setNotice(null), [])
  const value = useMemo(() => ({ notice, showNotice, clearNotice }), [notice, showNotice, clearNotice])
  return <NoticeContext.Provider value={value}>{children}</NoticeContext.Provider>
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/admin"
  // Lançar/editar tem a própria barra de baixo (total e "Mandar pra fila") e a seta de voltar.
  const orderForm = pathname.startsWith("/admin/pedido")

  return (
    <QueueProvider>
      <NoticeProvider>
        <div
          className="min-h-screen bg-stone-950 text-stone-100"
          style={{
            ["--admin-nav-h" as string]: orderForm ? "0px" : "calc(68px + env(safe-area-inset-bottom))",
            ["--admin-bottom" as string]: "var(--admin-nav-h)",
            paddingBottom: "var(--admin-nav-h)",
          }}
        >
          {/* Faixa da barra de status: um espaço fixo na página e uma tampa fixa na tela, sempre da
              mesma altura. Os avisos ficam por cima do conteúdo e nunca ocupam lugar: quando
              aparecem ou somem, nada embaixo do dedo muda de posição. */}
          <div aria-hidden="true" style={{ height: "env(safe-area-inset-top)" }} />
          <div
            aria-hidden="true"
            className="fixed inset-x-0 top-0 z-40 bg-stone-950"
            style={{ height: "env(safe-area-inset-top)" }}
          />
          <div
            className="pointer-events-none fixed inset-x-0 z-50 flex flex-col"
            style={{ top: "env(safe-area-inset-top)" }}
          >
            <OfflineBanner />
            <PrinterBanner />
            <SoundBanner />
          </div>
          <div className="mx-auto max-w-xl">{children}</div>
          {!orderForm && <BottomNav pathname={pathname} />}
        </div>
      </NoticeProvider>
    </QueueProvider>
  )
}

function OfflineBanner() {
  const { online } = useQueue()
  if (online) return null
  return (
    <div
      role="alert"
      className="pointer-events-auto flex items-center justify-center gap-2 bg-red-700 px-4 py-3 text-[16px] font-bold text-white shadow-lg"
    >
      <WifiOff size={18} aria-hidden="true" /> Sem conexão – tentando de novo
    </div>
  )
}

function SoundBanner() {
  const [ready, setReady] = useState(true)

  useEffect(() => {
    const check = () => setReady(isAudioReady())
    // Qualquer toque na tela já libera o som; o aviso é só um lembrete.
    const onTouch = () => {
      if (!isAudioReady()) unlockAudio()
    }
    // O aviso some só depois do clique terminar (e nunca no meio do toque): assim o toque que
    // começou nele não cai no que estava embaixo.
    const afterClick = () => setTimeout(check, 100)
    check()
    document.addEventListener("pointerdown", onTouch)
    document.addEventListener("click", afterClick)
    document.addEventListener("visibilitychange", check)
    return () => {
      document.removeEventListener("pointerdown", onTouch)
      document.removeEventListener("click", afterClick)
      document.removeEventListener("visibilitychange", check)
    }
  }, [])

  if (ready) return null
  return (
    <button
      type="button"
      onClick={() => unlockAudio()}
      className="pointer-events-auto flex min-h-[48px] w-full items-center justify-center gap-2 bg-amber-400 px-4 text-[16px] font-extrabold text-stone-900 shadow-lg"
    >
      <Volume2 size={20} aria-hidden="true" /> Toque para ativar o som
    </button>
  )
}

function BottomNav({ pathname }: { pathname: string }) {
  const [moreOpen, setMoreOpen] = useState(false)
  const { conversationsWaiting: waiting } = useQueue()
  const chats = waiting !== null
  const tabs = chats ? [...TABS.filter((t) => t.href !== HISTORY_LINK.href), CHATS_TAB] : TABS
  const links = chats ? [HISTORY_LINK, ...MORE_LINKS] : MORE_LINKS
  const moreActive = links.some((l) => pathname.startsWith(l.href))

  useEffect(() => setMoreOpen(false), [pathname])

  return (
    <>
      {moreOpen && <MoreSheet links={links} onClose={() => setMoreOpen(false)} />}
      <nav
        aria-label="Painel"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-stone-800 bg-stone-950"
        style={{ height: "var(--admin-nav-h)", paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {tabs.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname)
          const badge = href === CHATS_TAB.href && waiting !== null && waiting > 0 ? waiting : null
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              aria-label={badge === null ? undefined : `${label}, ${badge} esperando você`}
              className={`relative flex flex-col items-center justify-center gap-1 text-[13px] font-bold ${
                active ? "text-orange-400" : "text-stone-400"
              }`}
            >
              <Icon size={24} strokeWidth={active ? 2.6 : 2} aria-hidden="true" />
              {label}
              {badge !== null && (
                <span aria-hidden="true" className="absolute left-1/2 top-1.5 ml-1.5 min-w-[20px] rounded-full bg-amber-400 px-1 text-center text-[13px] font-extrabold leading-5 text-stone-950">
                  {badge}
                </span>
              )}
            </Link>
          )
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          className={`flex flex-col items-center justify-center gap-1 text-[13px] font-bold ${
            moreActive || moreOpen ? "text-orange-400" : "text-stone-400"
          }`}
        >
          <Menu size={24} aria-hidden="true" />
          Mais
        </button>
      </nav>
    </>
  )
}

function MoreSheet({ links, onClose }: { links: { href: string; label: string }[]; onClose: () => void }) {
  // Sem "Sair do painel": sair agora remove o aparelho, e ele só volta com um código novo.
  // Quem quiser tirar este celular do painel faz isso em Aparelhos, com aviso.
  return (
    <div className="fixed inset-0 z-[35]" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60" aria-hidden="true" />
      <div
        role="menu"
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-x-0 flex flex-col gap-2 rounded-t-3xl border-t border-stone-800 bg-stone-900 p-4"
        style={{ bottom: "var(--admin-nav-h)" }}
      >
        <div className="flex items-center justify-between pb-1">
          <span className="text-[15px] font-bold uppercase tracking-wider text-stone-400">Mais</span>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-xl text-stone-300">
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            role="menuitem"
            className="flex min-h-[56px] items-center rounded-xl bg-stone-800 px-4 text-[18px] font-bold text-stone-50"
          >
            {l.label}
          </Link>
        ))}
      </div>
    </div>
  )
}
