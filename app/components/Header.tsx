import Image from "next/image"
import { STORE_HOURS, STORE_HOURS_LABEL } from "@/lib/domain/storeHours"

const hour = (hhmm: string) => {
    const [h, m] = hhmm.split(":")
    return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`
}
const DAYS = STORE_HOURS_LABEL.split(" · ")[0] // "Quinta a domingo"

export function Header({ storeOpen }: { storeOpen: boolean }) {
    return (
        <header className="px-4 pt-5 pb-4 text-center">
            <h1 className="sr-only">Japa Pastel</h1>
            {/* Logo com fundo preto: "screen" some com o preto e a máscara apaga as bordas do recorte. */}
            <Image
                src="/assets/japa-wordmark.jpg"
                alt=""
                width={640}
                height={250}
                priority
                className="jp-wordmark mx-auto w-[min(280px,78vw)] h-auto mix-blend-screen"
            />
            {storeOpen && (
                <p className="mt-1 inline-flex items-center gap-2 text-[15px] font-semibold">
                    <span className="w-2 h-2 rounded-full bg-jp-ok shadow-[0_0_0_3px_rgba(79,180,106,.2)]" aria-hidden />
                    Aberto agora · até as {hour(STORE_HOURS.closesAt)}
                </p>
            )}
            <p className="text-sm text-jp-muted mt-0.5">
                {DAYS}, das {hour(STORE_HOURS.opensAt)} às {hour(STORE_HOURS.closesAt)} · José Bonifácio
            </p>
        </header>
    )
}
