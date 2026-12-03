import { Figtree, Newsreader } from "next/font/google"

// Letras do link do cliente: Newsreader nos nomes e títulos, Figtree no resto. O painel segue com Poppins.
const display = Newsreader({
    subsets: ["latin"],
    style: ["normal", "italic"],
    axes: ["opsz"],
    variable: "--font-display",
    display: "swap",
    // O Next 13.5 não tem as medidas da Newsreader para a fonte reserva; Georgia fica parecida.
    adjustFontFallback: false,
    fallback: ["Georgia", "serif"],
})
const ui = Figtree({ subsets: ["latin"], variable: "--font-ui", display: "swap" })

export default function SiteLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className={`${display.variable} ${ui.variable} min-h-screen relative bg-jp-ground text-jp-ink font-ui`}>
            {children}
        </div>
    )
}
