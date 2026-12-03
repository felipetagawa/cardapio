import Image from "next/image"

interface PhotoSlotProps {
    /** Foto real do produto (cadastro). Sem foto, fica o quadro escuro com a borda dourada. */
    src: string | null
    variant: "wide" | "square"
    /** Texto por cima (só no "wide"), por exemplo o nome do recheio. */
    children?: React.ReactNode
}

// Nunca usar foto gerada ou de banco de imagens aqui: o cliente precisa ver o pastel de verdade.
export function PhotoSlot({ src, variant, children }: PhotoSlotProps) {
    if (variant === "square") {
        return (
            <div className="relative w-[72px] h-[72px] shrink-0 rounded-xl overflow-hidden jp-photo" aria-hidden>
                {src ? (
                    <Image src={src} alt="" fill sizes="72px" className="object-cover" />
                ) : (
                    <div className="absolute inset-x-0 top-2 h-1.5 jp-crimp" />
                )}
            </div>
        )
    }
    return (
        <div className="relative aspect-[16/7] rounded-xl overflow-hidden jp-photo flex flex-col justify-end">
            {src ? (
                <>
                    <Image src={src} alt="" fill sizes="(max-width: 640px) 100vw, 640px" className="object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" aria-hidden />
                </>
            ) : (
                <div className="absolute inset-x-0 top-3.5 h-2 jp-crimp" aria-hidden />
            )}
            {children && <div className="relative px-4 pb-3.5">{children}</div>}
        </div>
    )
}
