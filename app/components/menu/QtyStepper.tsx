import { Minus, Plus } from "lucide-react"

interface QtyStepperProps {
    quantity: number
    /** Nome do produto, para o leitor de tela: "Tirar um Frango". */
    name: string
    onDec: () => void
    onInc: () => void
    /** "dark" no cardápio; "paper" no resumo do pedido (fundo claro). */
    tone?: "dark" | "paper"
    /** Ocupa a largura toda (botão de versão no cartão de recheio). */
    wide?: boolean
}

export function QtyStepper({ quantity, name, onDec, onInc, tone = "dark", wide = false }: QtyStepperProps) {
    const minus =
        tone === "dark" ? "border-jp-red text-jp-ink active:bg-jp-red/20" : "border-jp-paper-ink/60 text-jp-paper-ink active:bg-black/5"
    return (
        <div className={`flex items-center gap-1 ${wide ? "w-full justify-between" : ""}`}>
            <button
                type="button"
                onClick={onDec}
                aria-label={quantity === 1 ? `Tirar ${name} do pedido` : `Tirar um ${name}`}
                className={`jp-tap w-9 h-9 rounded-full border-[1.5px] grid place-items-center transition-transform active:scale-95 ${minus}`}
            >
                <Minus size={18} strokeWidth={2.25} aria-hidden />
            </button>
            <span className="min-w-[24px] text-center font-bold tabular-nums" aria-live="polite">
                {quantity}
            </span>
            <button
                type="button"
                onClick={onInc}
                aria-label={`Pôr mais um ${name}`}
                className="jp-tap w-9 h-9 rounded-full bg-jp-red text-white grid place-items-center transition-transform active:scale-95"
            >
                <Plus size={18} strokeWidth={2.25} aria-hidden />
            </button>
        </div>
    )
}
