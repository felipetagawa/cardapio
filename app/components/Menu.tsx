"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Search, X } from "lucide-react"
import type { CatalogExtra, CatalogProduct } from "@/lib/catalog"
import { buildMenu, versionLabel, type MenuSection } from "@/lib/domain/menuLayout"
import { useCart, type CartItem } from "../context/CartContext"
import { ItemRow } from "./menu/ItemRow"
import { PhotoSlot } from "./menu/PhotoSlot"
import { ReorderCard } from "./menu/ReorderCard"
import { UndoToast, type UndoNotice } from "./menu/UndoToast"
import { VersionGrid, type CartControls } from "./menu/VersionGrid"

// Títulos das seções no cardápio do cliente (a faixa de categorias usa o nome curto do cadastro).
const SECTION_COPY: Record<string, { title: string; note?: string }> = {
    salgados: { title: "Pastéis salgados", note: "Escolha o recheio e a versão. Acréscimos você escolhe no pedido." },
    especial: { title: "Especiais" },
    gourmet: { title: "Gourmet", note: "As receitas da casa." },
    doce: { title: "Pastéis doces" },
    bebidas: { title: "Bebidas" },
}
// Seções que viram um cartão só, com a grade de botões (todos com o mesmo recheio-base ou o mesmo tipo).
const GROUPED = new Set(["especial", "doce"])
// Altura da barra presa no topo (busca + categorias), para a rolagem parar logo abaixo dela.
const STICKY_OFFSET = 124

/** "Especial Frango" → "Frango" quando todos os itens começam com a mesma palavra. */
function groupLabel(items: CatalogProduct[]) {
    const first = items[0]?.name.split(" ")[0]
    const shared = items.length > 1 && items.every((p) => p.name.startsWith(first + " "))
    return (p: CatalogProduct) => (shared ? p.name.slice(first.length + 1) : p.name)
}

function sharedDescription(items: CatalogProduct[]): string | null {
    const d = items[0]?.description
    return d && items.every((p) => p.description === d) ? d : null
}

interface MenuProps {
    products: CatalogProduct[]
    extras: CatalogExtra[]
    storeOpen: boolean
}

export function Menu({ products, extras, storeOpen }: MenuProps) {
    const { cart, ready, addToCart, updateQuantity } = useCart()
    const [query, setQuery] = useState("")
    const [notice, setNotice] = useState<UndoNotice | null>(null)
    const [active, setActive] = useState<string | null>(null)
    const menuTop = useRef<HTMLDivElement>(null)
    const pillsRef = useRef<HTMLElement>(null)
    const cartRef = useRef(cart)
    cartRef.current = cart

    const closeNotice = useCallback(() => setNotice(null), [])
    const searching = query.trim() !== ""
    const sections = useMemo(() => buildMenu(products, query), [products, query])
    const allSections = useMemo(() => buildMenu(products, ""), [products])
    const results = sections.reduce((n, s) => n + s.items.length + s.cards.reduce((m, c) => m + c.items.length, 0), 0)

    // Tira uma unidade: primeiro da linha sem acréscimos (a que o cardápio pôs), senão da mais recente.
    const decProduct = (productId: number) => {
        const lines = cartRef.current.filter((i) => i.id === productId)
        const line = lines.find((l) => !l.extras?.length && !l.removals?.length) ?? lines[lines.length - 1]
        if (line) updateQuantity(line.internalId!, line.quantity - 1)
    }

    const controls: CartControls = {
        storeOpen,
        qtyOf: (id) => cart.reduce((n, i) => (i.id === id ? n + i.quantity : n), 0),
        add: (p, fromMenu) => {
            addToCart({ id: p.id, name: p.name, price: p.price, quantity: 1, extras: [] })
            setNotice(
                fromMenu
                    ? { key: Date.now(), message: <><b className="font-semibold">{p.name}</b> no pedido</>, onUndo: () => decProduct(p.id) }
                    : null
            )
        },
        dec: (p) => {
            decProduct(p.id)
            setNotice(null)
        },
    }

    const reorder = (items: CartItem[], skipped: number) => {
        items.forEach(addToCart)
        setNotice({
            key: Date.now(),
            message:
                skipped > 0
                    ? `Último pedido no carrinho. ${skipped === 1 ? "1 item saiu" : `${skipped} itens saíram`} do cardápio e ficou de fora.`
                    : "Último pedido no carrinho. Confira em Ver pedido.",
        })
    }

    // Busca: os resultados começam logo abaixo da barra.
    useEffect(() => {
        const el = menuTop.current
        if (!el || !searching) return
        const top = el.getBoundingClientRect().top + window.scrollY
        if (window.scrollY > top) window.scrollTo({ top })
    }, [query, searching])

    // Categoria atual acesa na faixa, conforme a rolagem.
    useEffect(() => {
        if (searching) return
        let frame = 0
        const onScroll = () => {
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(() => {
                let current: string | null = null
                for (const s of allSections) {
                    const el = document.getElementById(`cat-${s.slug}`)
                    if (el && el.getBoundingClientRect().top <= STICKY_OFFSET + 8) current = s.slug
                }
                setActive(current ?? allSections[0]?.slug ?? null)
            })
        }
        onScroll()
        window.addEventListener("scroll", onScroll, { passive: true })
        return () => {
            cancelAnimationFrame(frame)
            window.removeEventListener("scroll", onScroll)
        }
    }, [allSections, searching])

    useEffect(() => {
        const nav = pillsRef.current
        const pill = nav?.querySelector<HTMLElement>(`[data-slug="${active}"]`)
        if (nav && pill) nav.scrollTo({ left: pill.offsetLeft - 14, behavior: "smooth" })
    }, [active])

    const goTo = (slug: string) => {
        document.getElementById(`cat-${slug}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
    }

    return (
        <>
            {storeOpen && ready && cart.length === 0 && !searching && (
                <ReorderCard products={products} extras={extras} onReorder={reorder} />
            )}

            <div ref={menuTop} />
            <div className="sticky top-0 z-30 bg-jp-ground border-b border-jp-line">
                <div className="max-w-xl mx-auto">
                    <div className="px-3.5 pt-2.5 pb-2">
                        <label htmlFor="menu-search" className="sr-only">
                            Buscar sabor ou ingrediente
                        </label>
                        <div className="relative">
                            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-jp-muted pointer-events-none" aria-hidden />
                            <input
                                id="menu-search"
                                type="search"
                                enterKeyHint="search"
                                autoComplete="off"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                                placeholder="Buscar sabor ou ingrediente"
                                className="jp-search w-full h-12 rounded-full bg-jp-panel border border-jp-line pl-11 pr-12 text-base text-jp-ink placeholder:text-jp-muted focus:outline-none focus:border-jp-gold/70 focus:ring-2 focus:ring-jp-gold/30"
                            />
                            {searching && (
                                <button
                                    type="button"
                                    onClick={() => setQuery("")}
                                    aria-label="Limpar busca"
                                    className="jp-tap absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full grid place-items-center text-jp-muted active:bg-white/10"
                                >
                                    <X size={18} aria-hidden />
                                </button>
                            )}
                        </div>
                    </div>
                    {!searching && (
                        <nav ref={pillsRef} aria-label="Categorias" className="flex gap-2 overflow-x-auto px-3.5 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            {allSections.map((s) => (
                                <a
                                    key={s.slug}
                                    href={`#cat-${s.slug}`}
                                    data-slug={s.slug}
                                    onClick={(e) => {
                                        e.preventDefault()
                                        goTo(s.slug)
                                    }}
                                    aria-current={active === s.slug ? "true" : undefined}
                                    className={`jp-tap shrink-0 rounded-full border px-[15px] py-2 text-[15px] font-semibold leading-tight transition-colors ${active === s.slug ? "bg-jp-red border-jp-red text-white" : "border-jp-red/75 text-jp-ink"}`}
                                >
                                    {s.name}
                                </a>
                            ))}
                        </nav>
                    )}
                </div>
            </div>

            <div id="menu" className="max-w-xl mx-auto">
                {searching && results > 0 && (
                    <p className="px-3.5 pt-3 text-sm text-jp-muted" aria-live="polite">
                        {results === 1 ? "1 resultado" : `${results} resultados`} para “{query.trim()}”
                    </p>
                )}
                {searching && results === 0 && (
                    <div className="px-6 py-14 text-center" aria-live="polite">
                        <p className="font-display font-semibold text-[26px] leading-tight">Nada encontrado</p>
                        <p className="text-jp-muted mt-2 text-[15px] text-pretty">
                            Não achamos “{query.trim()}”. Tente outro sabor ou ingrediente, como frango, calabresa ou bacon.
                        </p>
                        <button
                            type="button"
                            onClick={() => setQuery("")}
                            className="jp-tap mt-5 min-h-[44px] px-5 rounded-full border border-jp-red text-jp-ink font-semibold"
                        >
                            Limpar busca
                        </button>
                    </div>
                )}
                {sections.map((s) => (
                    <MenuSectionView key={s.slug} section={s} searching={searching} controls={controls} />
                ))}
            </div>

            <UndoToast notice={notice} onClose={closeNotice} />
        </>
    )
}

function MenuSectionView({ section, searching, controls }: { section: MenuSection; searching: boolean; controls: CartControls }) {
    const copy = SECTION_COPY[section.slug] ?? { title: section.name }
    const grouped = GROUPED.has(section.slug) && section.items.length > 0
    return (
        <section id={`cat-${section.slug}`} aria-labelledby={`h-${section.slug}`} className="px-3.5 pt-8 scroll-mt-[124px]">
            <h2 id={`h-${section.slug}`} className="font-display font-semibold text-[30px] leading-[1.05] tracking-[-0.015em] text-balance">
                {copy.title}
            </h2>
            {copy.note && !searching && <p className="mt-1.5 text-[15px] leading-snug text-jp-muted text-pretty">{copy.note}</p>}

            {section.cards.map((card) => (
                <div key={card.row} className="mt-3.5 pt-4 pb-1 border-t border-jp-line">
                    <PhotoSlot src={card.items.find((p) => p.image)?.image ?? null} variant="wide">
                        <h3 className="font-display font-semibold text-[34px] leading-none tracking-[-0.02em]">{card.row}</h3>
                    </PhotoSlot>
                    <VersionGrid items={card.items} label={versionLabel} controls={controls} />
                </div>
            ))}

            {grouped ? (
                <div className="mt-3.5 pt-4 pb-1 border-t border-jp-line">
                    {!searching && <PhotoSlot src={section.items.find((p) => p.image)?.image ?? null} variant="wide" />}
                    {sharedDescription(section.items) && (
                        <p className={`${searching ? "" : "mt-3 "}text-[15px] leading-snug text-jp-muted text-pretty`}>{sharedDescription(section.items)}</p>
                    )}
                    <VersionGrid items={section.items} label={groupLabel(section.items)} controls={controls} />
                </div>
            ) : (
                <div className={section.cards.length ? "mt-2" : "mt-3"}>
                    {section.items.map((p) => (
                        <ItemRow key={p.id} product={p} controls={controls} />
                    ))}
                </div>
            )}
        </section>
    )
}
