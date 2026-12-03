"use client"

import { useNotice } from "../AdminShell"
import { UndoToast } from "../UndoToast"

// Mostra o aviso do painel (por exemplo "Pedido #4 apagado") em telas que não são a fila.
export function NoticeToast() {
  const { notice, clearNotice } = useNotice()
  if (!notice) return null
  return <UndoToast key={notice.key} message={notice.message} onClose={clearNotice} durationMs={5000} />
}
