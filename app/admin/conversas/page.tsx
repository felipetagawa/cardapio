"use client"

import Link from "next/link"
import { useState } from "react"
import { ChevronRight } from "lucide-react"
import { formatBRL } from "@/lib/domain/format"
// Só os tipos: panel.ts usa o Prisma e não pode ir para o navegador.
import type { ConversationSummary, WhatsappSettings } from "@/lib/whatsapp/panel"
import { call, usePoll } from "./api"
import { TONES, describe, shownPhone, shownTime } from "./view"

type Data = { settings: WhatsappSettings; conversations: ConversationSummary[] }

export default function ConversationsPage() {
  const { data, error, setData } = usePoll<Data>("")
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const save = async (next: { replies: boolean; clientConfirms: boolean }) => {
    if (!data || saving) return
    setSaving(true)
    setSaveError(null)
    try {
      const { settings } = await call<{ settings: WhatsappSettings }>("", { method: "PUT", body: next })
      setData({ ...data, settings })
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Não deu certo. Tente de novo")
    } finally {
      setSaving(false)
    }
  }

  const settings = data?.settings
  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-0.5 border-b border-stone-800 px-4 pb-4 pt-4">
        <h1 className="text-[30px] font-extrabold leading-tight tracking-tight">Conversas</h1>
        <p className="text-[15px] text-stone-400">Pedidos escritos no WhatsApp, nas últimas 12 horas.</p>
      </header>

      <main className="flex flex-col gap-3 px-4 pb-6 pt-4">
        {(saveError ?? (data ? null : error)) && (
          <p role="alert" className="rounded-xl bg-red-950 px-3.5 py-2.5 text-[16px] font-bold text-red-200">
            {saveError ?? error}
          </p>
        )}
        {!data || !settings ? (
          !error && <p className="py-10 text-center text-[17px] text-stone-400">Carregando as conversas…</p>
        ) : (
          <>
            {data.conversations.length === 0 && (
              <p className="py-8 text-center text-[17px] text-stone-400">Nenhuma conversa nas últimas 12 horas.</p>
            )}
            {data.conversations.map((c) => (
              <Row key={c.id} c={c} replies={settings.replies} />
            ))}

            <section className="mt-3 flex flex-col gap-2">
              <h2 className="text-[13px] font-bold uppercase tracking-wider text-stone-400">Como funciona</h2>
              <Switch
                on={settings.replies}
                disabled={saving}
                label="Responder o cliente"
                text={
                  !settings.replies
                    ? "O sistema só lê e monta o pedido. Quem responde é você."
                    : settings.isOpen
                      ? "O sistema pergunta o que falta e manda o resumo."
                      : "A loja está fechada: agora ele só lê, sem responder."
                }
                onToggle={() => save({ replies: !settings.replies, clientConfirms: settings.clientConfirms })}
              />
              <Switch
                on={settings.clientConfirms}
                disabled={saving || !settings.replies}
                label="O cliente também confirma"
                text={
                  !settings.replies
                    ? "Precisa das respostas ligadas."
                    : settings.clientConfirms
                      ? 'O "pode" do cliente já manda para a Fila.'
                      : "Só você confirma: o pedido espera o seu toque."
                }
                onToggle={() => save({ replies: settings.replies, clientConfirms: !settings.clientConfirms })}
              />
            </section>
          </>
        )}
      </main>
    </div>
  )
}

function Row({ c, replies }: { c: ConversationSummary; replies: boolean }) {
  const d = describe(c, replies)
  return (
    <Link href={`/admin/conversas/${c.id}`} className="flex items-center gap-2 rounded-2xl border border-stone-800 bg-stone-900 p-4">
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-[19px] font-extrabold text-stone-50">{c.name ?? shownPhone(c.phone) ?? "Sem nome"}</span>
          <span className="ml-auto shrink-0 text-[14px] tabular-nums text-stone-400">{shownTime(c.lastAt)}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <span className={`rounded-md px-2 py-0.5 text-[14px] font-extrabold ${TONES[d.tone]}`}>{d.label}</span>
          {c.total !== null && <span className="text-[16px] font-bold tabular-nums text-stone-100">{formatBRL(c.total)}</span>}
        </span>
        <span className="line-clamp-2 text-[15px] leading-snug text-stone-300">{d.text ?? c.lastText}</span>
      </span>
      <ChevronRight size={20} className="shrink-0 text-stone-500" aria-hidden="true" />
    </Link>
  )
}

function Switch({ on, disabled, label, text, onToggle }: { on: boolean; disabled: boolean; label: string; text: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      disabled={disabled}
      className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-stone-700 bg-stone-900 px-4 py-2.5 text-left disabled:opacity-60"
    >
      <span className="flex flex-1 flex-col">
        <span className="text-[18px] font-bold text-stone-50">{label}</span>
        <span className="text-[14px] text-stone-400">{text}</span>
      </span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-green-500" : "bg-stone-600"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  )
}
