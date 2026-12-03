"use client"

import { useEffect } from "react"

export type UndoNotice = { key: number; message: React.ReactNode; onUndo?: () => void }

// Aviso curto logo acima da comanda: "Frango c/ Catupiry no pedido · Desfazer".
export function UndoToast({ notice, onClose }: { notice: UndoNotice | null; onClose: () => void }) {
    useEffect(() => {
        if (!notice) return
        const t = setTimeout(onClose, notice.onUndo ? 4500 : 3500)
        return () => clearTimeout(t)
    }, [notice, onClose])

    if (!notice) return null
    return (
        <div
            role="status"
            className="fixed left-3 right-3 z-50 mx-auto max-w-xl bottom-[calc(104px+env(safe-area-inset-bottom))] flex items-center gap-3 bg-jp-paper text-jp-paper-ink rounded-xl pl-4 pr-1.5 py-1.5 shadow-[0_10px_24px_rgba(0,0,0,.55)] motion-safe:animate-[jp-up_.2s_ease-out]"
        >
            <p className="flex-1 text-[15px] leading-snug">{notice.message}</p>
            {notice.onUndo && (
                <button
                    type="button"
                    onClick={() => {
                        notice.onUndo?.()
                        onClose()
                    }}
                    className="jp-tap min-h-[44px] px-4 rounded-lg bg-jp-red text-white font-bold text-[15px]"
                >
                    Desfazer
                </button>
            )}
        </div>
    )
}
