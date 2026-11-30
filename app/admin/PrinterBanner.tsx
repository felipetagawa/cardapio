"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import { ChevronRight, Printer, X } from "lucide-react"
import { useQueue } from "./QueueProvider"

/**
 * Problema na impressão, no topo de todas as telas do painel; o toque leva para a tela Impressora.
 * Fica por cima do conteúdo, como o aviso de sem conexão. Como um problema pode durar horas (a
 * estação desligada à noite), dá para fechar: senão ele tamparia o "Loja aberta" e a seta de
 * voltar. Um problema diferente aparece de novo.
 */
export function PrinterBanner() {
  const { printer, online } = useQueue()
  const pathname = usePathname() ?? ""
  const [closed, setClosed] = useState<string | null>(null)
  const problem = printer?.configured ? printer.problem : null

  // Problema resolvido: o próximo (mesmo que seja igual, como acabar o papel de novo) aparece.
  useEffect(() => {
    if (!problem) setClosed(null)
  }, [problem])

  // Sem conexão, o aviso vermelho já explica. Na tela Impressora, a frase grande mostra o mesmo.
  if (!online || !problem || problem === closed || pathname.startsWith("/admin/impressora")) return null
  return (
    <div role="alert" className="pointer-events-auto flex items-stretch bg-amber-500 text-stone-950 shadow-lg">
      <Link
        href="/admin/impressora"
        className="flex min-h-[48px] flex-1 items-center justify-center gap-2 py-2.5 pl-4 text-[16px] font-bold"
      >
        <Printer size={18} className="shrink-0" aria-hidden="true" />
        <span className="leading-tight">{problem}</span>
        <ChevronRight size={18} className="shrink-0" aria-hidden="true" />
      </Link>
      <button
        type="button"
        onClick={() => setClosed(problem)}
        aria-label="Fechar aviso"
        className="flex w-12 shrink-0 items-center justify-center"
      >
        <X size={20} aria-hidden="true" />
      </button>
    </div>
  )
}
