"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { toast } from "react-toastify"
import { ArrowLeft, MessageCircle, Pencil, Plus } from "lucide-react"
import { useCart, type CartExtra, type CartItem } from "../context/CartContext"
import AddressAutocomplete from "./AddressAutocomplete"
import { CheckoutExtras } from "./CheckoutExtras"
import { CheckoutRemovals } from "./CheckoutRemovals"
import { removalsLabel } from "@/lib/domain/removals"
import { QtyStepper } from "./menu/QtyStepper"
import { addressSummary, CUSTOMER_KEY, parseSavedCustomer, type SavedCustomer } from "@/lib/domain/customerProfile"
import { REORDER_KEY, type ReorderLine } from "@/lib/domain/reorder"
import { SHOP_WHATSAPP } from "@/lib/config"
import { formatBRL, paymentLabel, type PaymentMethod } from "@/lib/domain/format"
import { priceOrder } from "@/lib/domain/pricing"
import { normalizePhoneBR, waLink } from "@/lib/domain/whatsapp"
import type { ParsedAddress } from "@/lib/maps/parsePlace"
import { applySuggestion, clearSuggestion, shouldKeepPlace, type AddressFields } from "@/lib/maps/suggestion"

/** extraIds: acréscimos que o cliente pode pôr neste produto. */
export type CheckoutProduct = { id: number; name: string; price: number; allowExtras: boolean; ingredients: string[]; extraIds: number[] }

interface CheckoutClientProps {
    products: CheckoutProduct[]
    availableExtras: CartExtra[]
    storeOpen: boolean
}

// Confirmação do último pedido: volta a aparecer se o cliente recarregar ou voltar do WhatsApp.
const LAST_ORDER_KEY = "jp_last_order"

type LastOrder = {
    number: number
    items: { name: string; quantity: number; extras: string[]; removals?: string[]; lineTotal: number }[]
    subtotal: number
    deliveryFee: number
    total: number
    address: string | null
    neighborhood: string | null
    paymentMethod: PaymentMethod | null
    changeFor: number | null
    message: string
}

type Field = "name" | "phone" | "street" | "paymentMethod" | "changeFor"
const FIELD_ORDER: Field[] = ["name", "phone", "street", "paymentMethod", "changeFor"]
type Errors = Partial<Record<Field, string>>

const PAYMENT_METHODS: PaymentMethod[] = ["PIX", "DINHEIRO", "CARTAO"]
// Mesmos limites da rota pública (app/api/orders/route.ts).
const MAX_NAME = 80
const MAX_ADDRESS = 200
const MAX_NEIGHBORHOOD = 80

const inputClass = (invalid: boolean) =>
    `w-full min-h-[48px] rounded-[10px] px-3 text-base text-jp-paper-ink bg-white placeholder:text-jp-paper-muted/80 focus:outline-none focus:ring-2 focus:ring-jp-red-deep/60 ${invalid ? "border-2 border-[#b3261e]" : "border-[1.5px] border-[#b3a797]"}`

// Guarda no celular (sem login) só depois de um pedido aceito. Sem armazenamento, segue sem guardar.
function storeLocal(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value))
    } catch {
        // aba privada ou armazenamento cheio: o próximo pedido só não vem preenchido
    }
}

// Aceita "50", "50,00", "R$ 50" ou "1.000,00".
function parseMoney(raw: string): number | null {
    let s = raw.replace(/[^\d,.]/g, "")
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".")
    const value = Number(s)
    return s !== "" && Number.isFinite(value) && value > 0 ? value : null
}

function readLastOrder(): LastOrder | null {
    try {
        const saved = sessionStorage.getItem(LAST_ORDER_KEY)
        const order = saved ? (JSON.parse(saved) as LastOrder) : null
        return order && typeof order.number === "number" && Array.isArray(order.items) ? order : null
    } catch {
        return null
    }
}

export function CheckoutClient({ products, availableExtras, storeOpen }: CheckoutClientProps) {
    const { cart, ready, clearCart, removeFromCart, updateQuantity, updateItemExtras, updateItemRemovals } = useCart()
    const [lastOrder, setLastOrder] = useState<LastOrder | null>(null)
    const [lastOrderChecked, setLastOrderChecked] = useState(false)

    const [name, setName] = useState("")
    const [phone, setPhone] = useState("")
    const [street, setStreet] = useState("")
    const [number, setNumber] = useState("")
    const [complement, setComplement] = useState("")
    const [neighborhood, setNeighborhood] = useState("")
    const [reference, setReference] = useState("")
    const [place, setPlace] = useState<ParsedAddress | null>(null)
    // Como estavam número e bairro antes de escolher uma sugestão: o × da rua volta para eles.
    const beforePick = useRef<AddressFields | null>(null)
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null)
    const [changeFor, setChangeFor] = useState("")

    // Pedido rápido: dados do último pedido feito neste celular. Com eles, o formulário fica fechado num resumo.
    const [saved, setSaved] = useState<SavedCustomer | null>(null)
    const [editing, setEditing] = useState(true)

    const [errors, setErrors] = useState<Errors>({})
    const [formError, setFormError] = useState<string | null>(null)
    const [sending, setSending] = useState(false)
    const fieldRefs = useRef<Partial<Record<Field, HTMLElement | null>>>({})
    const formErrorRef = useRef<HTMLDivElement>(null)
    const refFor = (field: Field) => (el: HTMLElement | null) => {
        fieldRefs.current[field] = el
    }

    useEffect(() => {
        setLastOrder(readLastOrder())
        let profile: SavedCustomer | null = null
        try {
            profile = parseSavedCustomer(localStorage.getItem(CUSTOMER_KEY))
        } catch {
            profile = null
        }
        if (profile) {
            setName(profile.name)
            setPhone(profile.phone)
            setStreet(profile.street)
            setNumber(profile.number)
            setComplement(profile.complement)
            setNeighborhood(profile.neighborhood)
            setReference(profile.reference)
            setPlace(profile.place)
            setPaymentMethod(profile.paymentMethod)
            setSaved(profile)
            setEditing(false)
        }
        setLastOrderChecked(true)
    }, [])

    const forgetMe = () => {
        try {
            localStorage.removeItem(CUSTOMER_KEY)
            localStorage.removeItem(REORDER_KEY)
        } catch {
            // nada guardado de fato
        }
        ;[setName, setPhone, setStreet, setNumber, setComplement, setNeighborhood, setReference].forEach((set) => set(""))
        setPlace(null)
        setPaymentMethod(null)
        setSaved(null)
        setEditing(true)
    }

    const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
    const extraById = useMemo(() => new Map(availableExtras.map((e) => [e.id, e])), [availableExtras])

    // Linhas com preço e acréscimos atuais do cadastro (o servidor recalcula de qualquer jeito).
    const lines = useMemo(
        () =>
            cart.flatMap((item) => {
                const product = productById.get(item.id)
                if (!product) return []
                // Acréscimo guardado num produto que não aceita (doce, bebida) não vai: o servidor recusaria.
                const extras = (item.extras ?? []).filter((e) => product.extraIds.includes(e.id)).flatMap((e) => extraById.get(e.id) ?? [])
                const removals = product.allowExtras ? (item.removals ?? []) : []
                const unit = product.price + extras.reduce((s, e) => s + e.price, 0)
                return [{ item, product, extras, removals, lineTotal: unit * item.quantity }]
            }),
        [cart, productById, extraById]
    )

    // Produto que saiu do cardápio não pode ir no pedido: tira do carrinho e avisa.
    useEffect(() => {
        if (!ready) return
        const gone = cart.filter((item) => !productById.has(item.id))
        gone.forEach((item) => {
            removeFromCart(item.internalId!)
            toast.info(`${item.name} saiu do cardápio e foi tirado do carrinho`, {
                toastId: `gone-${item.internalId}`,
                position: "top-center",
            })
        })
    }, [ready, cart, productById, removeFromCart])

    const prices = priceOrder(
        lines.map((l) => ({
            unitPrice: l.product.price,
            extrasPrice: l.extras.reduce((s, e) => s + e.price, 0),
            quantity: l.item.quantity,
        })),
        false
    )

    const clearError = (field: Field) => {
        if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }))
    }

    // "<rua>, <número>, <complemento> (Ref.: <referência>)": sempre montado pelos campos.
    const composeAddress = () => {
        const ref = reference.trim()
        return [street.trim(), number.trim(), complement.trim()].filter(Boolean).join(", ") + (ref ? ` (Ref.: ${ref})` : "")
    }

    const validate = (): Errors => {
        const e: Errors = {}
        if (!name.trim()) e.name = "Escreva seu nome"
        if (composeAddress().length > MAX_ADDRESS) e.street = "Endereço comprido demais: encurte o complemento ou a referência"
        if (phone.trim() && !normalizePhoneBR(phone)) e.phone = "Confira o telefone, com DDD"
        if (!street.trim()) e.street = "Escreva a rua da entrega"
        if (!paymentMethod) e.paymentMethod = "Escolha como vai pagar"
        if (paymentMethod === "DINHEIRO" && changeFor.trim()) {
            const value = parseMoney(changeFor)
            if (value === null) e.changeFor = "Escreva só o valor, por exemplo 50"
            else if (value < prices.total) e.changeFor = `O troco precisa ser para ${formatBRL(prices.total)} ou mais`
        }
        return e
    }

    const focusFirstError = (e: Errors) => {
        const first = FIELD_ORDER.find((f) => e[f])
        const el = first ? fieldRefs.current[first] : null
        if (!el) return
        el.scrollIntoView({ behavior: "smooth", block: "center" })
        el.focus({ preventScroll: true })
    }

    const showFormError = (message: string) => {
        setFormError(message)
        requestAnimationFrame(() => formErrorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }))
    }

    const handleFinish = async () => {
        if (sending || lines.length === 0) return
        const found = validate()
        setErrors(found)
        setFormError(null)
        if (Object.keys(found).length > 0) {
            // Erro num campo escondido no resumo "Entregar para": abre o formulário antes de focar.
            setEditing(true)
            requestAnimationFrame(() => focusFirstError(found))
            return
        }

        setSending(true)
        try {
            const response = await fetch("/api/orders", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    customerName: name.trim(),
                    customerPhone: phone.trim() || null,
                    pickup: false,
                    address: composeAddress(),
                    neighborhood: neighborhood.trim() || place?.neighborhood || null,
                    lat: place?.lat ?? null,
                    lng: place?.lng ?? null,
                    addressInCity: place?.inCity ?? false,
                    paymentMethod,
                    changeFor: paymentMethod === "DINHEIRO" ? parseMoney(changeFor) : null,
                    items: lines.map((l) => ({
                        productId: l.product.id,
                        quantity: l.item.quantity,
                        extraIds: l.extras.map((e) => e.id),
                        removals: l.removals,
                    })),
                }),
            })
            const data = await response.json().catch(() => ({}))
            if (response.status === 201) {
                const order = data as LastOrder
                try {
                    sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order))
                } catch {
                    // Sem armazenamento: a confirmação aparece agora, só não volta num recarregar.
                }
                storeLocal(CUSTOMER_KEY, {
                    name: name.trim(),
                    phone: phone.trim(),
                    street: street.trim(),
                    number: number.trim(),
                    complement: complement.trim(),
                    neighborhood: neighborhood.trim(),
                    reference: reference.trim(),
                    place,
                    paymentMethod,
                } satisfies SavedCustomer)
                storeLocal(
                    REORDER_KEY,
                    lines.map((l): ReorderLine => ({ productId: l.product.id, quantity: l.item.quantity, extraIds: l.extras.map((e) => e.id), removals: l.removals }))
                )
                setLastOrder(order)
                clearCart()
                window.scrollTo(0, 0)
                return
            }
            if (response.status === 409) {
                showFormError("Fechado agora. A pastelaria não está recebendo pedidos neste momento.")
            } else {
                showFormError(data.error ? `Não deu para enviar: ${data.error}` : "Não deu para enviar o pedido. Tente de novo.")
            }
        } catch {
            // A resposta pode ter se perdido depois de o pedido chegar: tentar de novo duplicaria.
            showFormError(
                "Não deu para confirmar se o pedido chegou. Ele pode ter chegado: confira no WhatsApp da pastelaria antes de tentar de novo."
            )
        } finally {
            setSending(false)
        }
    }

    if (!ready || !lastOrderChecked) return <div className="min-h-screen bg-jp-paper" aria-busy="true" />

    if (lines.length === 0) {
        if (lastOrder) return <OrderReceived order={lastOrder} />
        return (
            <div className="min-h-screen bg-jp-paper text-jp-paper-ink flex flex-col items-center justify-center px-6 text-center">
                <h1 className="font-display font-semibold text-[30px] leading-tight">Seu pedido está vazio</h1>
                <p className="mt-2 text-jp-paper-muted">Escolha os pastéis no cardápio e volte aqui para enviar.</p>
                <Link href="/" className="jp-tap mt-5 min-h-[48px] inline-flex items-center px-6 rounded-xl bg-jp-red text-white font-bold">
                    Ver o cardápio
                </Link>
            </div>
        )
    }

    const sectionTitle = "font-display font-semibold text-[23px] leading-tight tracking-[-0.01em]"

    return (
        <div className="min-h-screen bg-jp-paper text-jp-paper-ink">
            <header className="sticky top-0 z-20 bg-jp-paper border-b border-jp-paper-line">
                <div className="max-w-xl mx-auto px-4 py-1.5 flex items-center gap-2">
                    <Link href="/" className="jp-tap inline-flex items-center gap-1 font-semibold min-h-[44px] pr-2" aria-label="Voltar ao cardápio">
                        <ArrowLeft size={20} aria-hidden /> Cardápio
                    </Link>
                    <h1 className="font-display font-semibold text-[23px] leading-none tracking-[-0.01em]">Seu pedido</h1>
                </div>
            </header>

            <div className="max-w-xl mx-auto px-4 pb-10">
                {!storeOpen && (
                    <div role="status" className="bg-jp-red text-white rounded-xl px-4 py-3 mt-4">
                        <p className="font-display font-semibold text-xl leading-tight">Fechado agora</p>
                        <p className="text-[15px]">Dá para conferir o pedido, mas os pedidos estão pausados.</p>
                    </div>
                )}

                <section aria-label="Itens" className="pt-2">
                    {lines.map((line) => (
                        <CartLine
                            key={line.item.internalId}
                            item={line.item}
                            name={line.product.name}
                            extras={line.extras}
                            removals={line.removals}
                            ingredients={line.product.ingredients}
                            lineTotal={line.lineTotal}
                            allowExtras={line.product.extraIds.length > 0}
                            allowRemovals={line.product.allowExtras}
                            availableExtras={availableExtras.filter((e) => line.product.extraIds.includes(e.id))}
                            onQuantity={(q) => updateQuantity(line.item.internalId!, q)}
                            onUpdateExtras={updateItemExtras}
                            onUpdateRemovals={updateItemRemovals}
                        />
                    ))}
                    <Link href="/" className="jp-tap inline-flex items-center gap-1.5 min-h-[44px] font-semibold text-jp-red-ink">
                        <Plus size={18} aria-hidden /> Pôr mais itens
                    </Link>
                    <div className="mt-1 pt-2 border-t border-dashed border-jp-paper-line tabular-nums">
                        <div className="flex justify-between py-1 text-[15px]">
                            <span>Itens</span>
                            <span>{formatBRL(prices.subtotal)}</span>
                        </div>
                        <div className="flex justify-between py-1 text-[15px]">
                            <span>Entrega</span>
                            <span>{prices.deliveryFee > 0 ? formatBRL(prices.deliveryFee) : "grátis"}</span>
                        </div>
                        <div className="flex justify-between font-bold text-xl mt-1.5 pt-2.5 border-t-[1.5px] border-jp-paper-ink">
                            <span>Total</span>
                            <span>{formatBRL(prices.total)}</span>
                        </div>
                    </div>
                </section>

                {saved && !editing ? (
                    <section aria-labelledby="to-title" className="mt-6 pt-5 border-t border-dashed border-jp-paper-line">
                        <div className="flex items-start justify-between gap-3">
                            <h2 id="to-title" className={sectionTitle}>
                                Entregar para
                            </h2>
                            <button
                                type="button"
                                onClick={() => setEditing(true)}
                                className="jp-tap -mt-1.5 min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-full border-[1.5px] border-[#b3a797] font-semibold text-[15px]"
                            >
                                <Pencil size={15} aria-hidden /> Alterar
                            </button>
                        </div>
                        <div className="mt-2 rounded-xl bg-white border-[1.5px] border-[#d9cfc2] px-4 py-3">
                            <p className="font-semibold">
                                {name.trim()}
                                {phone.trim() && <span className="font-normal text-jp-paper-muted"> · {phone.trim()}</span>}
                            </p>
                            <p className="mt-0.5">{addressSummary({ ...saved, street, number, complement, neighborhood })}</p>
                            {reference.trim() && <p className="text-[15px] text-jp-paper-muted">Ref.: {reference.trim()}</p>}
                        </div>
                        <button type="button" onClick={forgetMe} className="jp-tap mt-1 min-h-[40px] text-[15px] text-jp-paper-muted underline underline-offset-4">
                            Não é você? Apagar meus dados
                        </button>
                    </section>
                ) : (
                    <>
                        <section aria-labelledby="you-title" className="mt-6 pt-5 border-t border-dashed border-jp-paper-line space-y-3">
                            <h2 id="you-title" className={sectionTitle}>
                                Seus dados
                            </h2>
                            <FieldBox id="name" label="Nome" error={errors.name}>
                                <input
                                    id="name"
                                    ref={refFor("name")}
                                    type="text"
                                    autoComplete="name"
                                    maxLength={MAX_NAME}
                                    value={name}
                                    onChange={(e) => {
                                        setName(e.target.value)
                                        clearError("name")
                                    }}
                                    className={inputClass(!!errors.name)}
                                    placeholder="Seu nome"
                                    aria-invalid={!!errors.name}
                                    aria-describedby={errors.name ? "name-error" : undefined}
                                />
                            </FieldBox>
                            <FieldBox id="phone" label="Telefone (WhatsApp)" optional error={errors.phone}>
                                <input
                                    id="phone"
                                    ref={refFor("phone")}
                                    type="tel"
                                    inputMode="tel"
                                    autoComplete="tel"
                                    value={phone}
                                    onChange={(e) => {
                                        setPhone(e.target.value)
                                        clearError("phone")
                                    }}
                                    className={inputClass(!!errors.phone)}
                                    placeholder="(17) 99999-9999"
                                    aria-invalid={!!errors.phone}
                                    aria-describedby={errors.phone ? "phone-error" : undefined}
                                />
                            </FieldBox>
                        </section>

                        <section aria-labelledby="address-title" className="mt-6 pt-5 border-t border-dashed border-jp-paper-line space-y-3">
                            <div>
                                <h2 id="address-title" className={sectionTitle}>
                                    Endereço de entrega
                                </h2>
                                <p className="text-[15px] text-jp-paper-muted mt-1">Entregamos só em José Bonifácio.</p>
                            </div>
                            <FieldBox id="street" label="Rua" error={errors.street}>
                                <AddressAutocomplete
                                    id="street"
                                    ref={refFor("street")}
                                    autoComplete="address-line1"
                                    value={street}
                                    onChange={(value) => {
                                        setStreet(value)
                                        setPlace(null)
                                        clearError("street")
                                    }}
                                    onSelect={(parsed) => {
                                        beforePick.current = { street, number, neighborhood }
                                        const filled = applySuggestion({ street, number, neighborhood }, parsed)
                                        setStreet(filled.street)
                                        setNumber(filled.number)
                                        setNeighborhood(filled.neighborhood)
                                        // Número digitado antes, diferente do da sugestão: o ponto da casa não vale.
                                        setPlace(shouldKeepPlace(parsed, filled.number) ? parsed : null)
                                    }}
                                    onClear={() => {
                                        const cleared = clearSuggestion({ street, number, neighborhood }, beforePick.current)
                                        beforePick.current = null
                                        setNumber(cleared.number)
                                        setNeighborhood(cleared.neighborhood)
                                        setPlace(null)
                                    }}
                                    placeholder="Rua ou avenida"
                                    className={inputClass(!!errors.street)}
                                    aria-invalid={!!errors.street}
                                    aria-describedby={errors.street ? "street-error" : undefined}
                                />
                            </FieldBox>
                            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
                                <FieldBox id="number" label="Número">
                                    <input
                                        id="number"
                                        type="text"
                                        inputMode="numeric"
                                        value={number}
                                        onChange={(e) => {
                                            setNumber(e.target.value)
                                            if (place && !shouldKeepPlace(place, e.target.value)) setPlace(null)
                                        }}
                                        className={inputClass(false)}
                                        placeholder="Nº"
                                    />
                                </FieldBox>
                                <FieldBox id="complement" label="Complemento" optional>
                                    <input
                                        id="complement"
                                        type="text"
                                        autoComplete="address-line2"
                                        value={complement}
                                        onChange={(e) => setComplement(e.target.value)}
                                        className={inputClass(false)}
                                        placeholder="Casa, apto..."
                                    />
                                </FieldBox>
                            </div>
                            <FieldBox id="neighborhood" label="Bairro" optional>
                                <input
                                    id="neighborhood"
                                    type="text"
                                    maxLength={MAX_NEIGHBORHOOD}
                                    value={neighborhood}
                                    onChange={(e) => setNeighborhood(e.target.value)}
                                    className={inputClass(false)}
                                    placeholder="Ex.: Centro"
                                />
                            </FieldBox>
                            <FieldBox id="reference" label="Ponto de referência" optional>
                                <input
                                    id="reference"
                                    type="text"
                                    value={reference}
                                    onChange={(e) => setReference(e.target.value)}
                                    className={inputClass(false)}
                                    placeholder="Ex.: perto da praça, portão azul"
                                />
                            </FieldBox>
                        </section>
                    </>
                )}

                <section aria-labelledby="pay-title" className="mt-6 pt-5 border-t border-dashed border-jp-paper-line">
                    <h2 id="pay-title" className={`${sectionTitle} mb-3`}>
                        Forma de pagamento
                    </h2>
                    <div
                        ref={refFor("paymentMethod")}
                        tabIndex={-1}
                        role="radiogroup"
                        aria-labelledby="pay-title"
                        aria-describedby={errors.paymentMethod ? "paymentMethod-error" : undefined}
                        className="grid grid-cols-3 gap-2 focus:outline-none"
                    >
                        {PAYMENT_METHODS.map((method) => (
                            <button
                                key={method}
                                type="button"
                                role="radio"
                                aria-checked={paymentMethod === method}
                                onClick={() => {
                                    setPaymentMethod(method)
                                    clearError("paymentMethod")
                                    if (method !== "DINHEIRO") clearError("changeFor")
                                }}
                                className={`jp-tap min-h-[52px] rounded-[10px] font-bold transition-colors ${paymentMethod === method
                                    ? "bg-jp-red border-[1.5px] border-jp-red text-white"
                                    : errors.paymentMethod
                                        ? "bg-white border-2 border-[#b3261e]"
                                        : "bg-white border-[1.5px] border-[#b3a797]"
                                    }`}
                            >
                                {paymentLabel(method)}
                            </button>
                        ))}
                    </div>
                    {errors.paymentMethod && (
                        <p id="paymentMethod-error" className="text-[#b3261e] text-[15px] font-semibold mt-1.5">
                            {errors.paymentMethod}
                        </p>
                    )}

                    {paymentMethod === "DINHEIRO" && (
                        <div className="mt-4">
                            <FieldBox id="changeFor" label="Troco para quanto?" optional error={errors.changeFor}>
                                <input
                                    id="changeFor"
                                    ref={refFor("changeFor")}
                                    type="text"
                                    inputMode="decimal"
                                    value={changeFor}
                                    onChange={(e) => {
                                        setChangeFor(e.target.value)
                                        clearError("changeFor")
                                    }}
                                    className={inputClass(!!errors.changeFor)}
                                    placeholder="Ex.: 50"
                                    aria-invalid={!!errors.changeFor}
                                    aria-describedby={errors.changeFor ? "changeFor-error" : undefined}
                                />
                            </FieldBox>
                        </div>
                    )}
                </section>

                {formError && (
                    <div ref={formErrorRef} role="alert" className="mt-6 bg-white border-2 border-[#b3261e] text-[#b3261e] font-semibold rounded-xl px-4 py-3">
                        {formError}
                    </div>
                )}

                <button
                    type="button"
                    onClick={handleFinish}
                    disabled={sending || !storeOpen}
                    className="jp-tap mt-6 w-full min-h-[58px] bg-jp-red disabled:bg-[#8d847b] text-white font-bold rounded-xl text-[19px] px-5 flex justify-between items-center gap-3 transition-transform enabled:active:scale-[.99]"
                >
                    <span>{!storeOpen ? "Fechado agora" : sending ? "Enviando..." : "Enviar pedido"}</span>
                    <span className="tabular-nums">{formatBRL(prices.total)}</span>
                </button>
                {!saved && storeOpen && (
                    <p className="mt-2.5 text-center text-[15px] text-jp-paper-muted text-pretty">
                        Na próxima vez, seus dados já vêm preenchidos neste celular.
                    </p>
                )}
            </div>
        </div>
    )
}

function FieldBox({
    id,
    label,
    optional,
    error,
    children,
}: {
    id: string
    label: string
    optional?: boolean
    error?: string
    children: React.ReactNode
}) {
    return (
        <div>
            <label htmlFor={id} className="block mb-1 font-semibold text-[15px]">
                {label} {optional && <span className="font-normal text-jp-paper-muted">(opcional)</span>}
            </label>
            {children}
            {error && (
                <p id={`${id}-error`} className="text-[#b3261e] text-[15px] font-semibold mt-1">
                    {error}
                </p>
            )}
        </div>
    )
}

interface CartLineProps {
    item: CartItem
    /** Nome do cadastro atual: é o produto que vai no pedido, não o nome guardado no aparelho. */
    name: string
    extras: CartExtra[]
    removals: string[]
    ingredients: string[]
    lineTotal: number
    allowExtras: boolean
    allowRemovals: boolean
    availableExtras: CartExtra[]
    /** 0 tira a linha do pedido. */
    onQuantity: (quantity: number) => void
    onUpdateExtras: (internalId: string, extras: CartExtra[]) => void
    onUpdateRemovals: (internalId: string, removals: string[]) => void
}

function CartLine({
    item,
    name,
    extras,
    removals,
    ingredients,
    lineTotal,
    allowExtras,
    allowRemovals,
    availableExtras,
    onQuantity,
    onUpdateExtras,
    onUpdateRemovals,
}: CartLineProps) {
    return (
        <div className="py-3.5 border-b border-dashed border-jp-paper-line">
            <div className="flex justify-between gap-3">
                <div className="min-w-0">
                    <p className="font-semibold leading-snug">{name}</p>
                    {removals.length > 0 && <p className="text-[15px] font-semibold text-jp-red-ink">{removalsLabel(removals)}</p>}
                    {extras.length > 0 && (
                        <ul className="text-[15px] text-jp-paper-muted mt-0.5">
                            {extras.map((e) => (
                                <li key={e.id}>
                                    + {e.name} ({formatBRL(e.price)})
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <p className="font-semibold whitespace-nowrap tabular-nums">{formatBRL(lineTotal)}</p>
            </div>
            <div className="flex items-center justify-between gap-2 mt-2">
                <div className="flex flex-wrap items-center gap-2">
                    {allowExtras && <CheckoutExtras cartItem={item} availableExtras={availableExtras} onUpdateExtras={onUpdateExtras} />}
                    {allowRemovals && (
                        <CheckoutRemovals cartItem={item} name={name} ingredients={ingredients} onUpdateRemovals={onUpdateRemovals} />
                    )}
                </div>
                <QtyStepper quantity={item.quantity} name={name} tone="paper" onDec={() => onQuantity(item.quantity - 1)} onInc={() => onQuantity(item.quantity + 1)} />
            </div>
        </div>
    )
}

function OrderReceived({ order }: { order: LastOrder }) {
    const where = order.address ? (order.neighborhood ? `${order.address} - ${order.neighborhood}` : order.address) : null
    return (
        <div className="min-h-screen bg-jp-paper text-jp-paper-ink">
            <div className="max-w-xl mx-auto px-4 pt-10 pb-10">
                <h1 className="text-center font-display font-semibold text-[42px] leading-[1.02] tracking-[-0.02em] text-balance">
                    Pedido #{order.number} recebido!
                </h1>
                <p className="mt-3 text-center text-pretty">
                    Seu pedido já está na fila da cozinha. Toque no botão abaixo para mandar o pedido no WhatsApp da
                    pastelaria. É por lá que a gente fala com você.
                </p>

                <a
                    href={waLink(SHOP_WHATSAPP, order.message)}
                    className="jp-tap mt-5 w-full min-h-[58px] bg-[#1f8f45] active:bg-[#18733a] text-white font-bold text-[19px] rounded-xl flex items-center justify-center gap-2 px-4"
                >
                    <MessageCircle size={22} aria-hidden />
                    Enviar no WhatsApp
                </a>

                <section aria-labelledby="summary-title" className="mt-7 tabular-nums">
                    <h2 id="summary-title" className="font-display font-semibold text-[23px] leading-tight">
                        Resumo
                    </h2>
                    <ul className="mt-1">
                        {order.items.map((item, i) => (
                            <li key={i} className="flex justify-between gap-3 py-2 border-b border-dashed border-jp-paper-line">
                                <span>
                                    <span className="font-semibold">
                                        {item.quantity}× {item.name}
                                    </span>
                                    {item.removals && item.removals.length > 0 && (
                                        <span className="block text-[15px] font-semibold text-jp-red-ink">{removalsLabel(item.removals)}</span>
                                    )}
                                    {item.extras.map((e) => (
                                        <span key={e} className="block text-[15px] text-jp-paper-muted">
                                            + {e}
                                        </span>
                                    ))}
                                </span>
                                <span className="whitespace-nowrap">{formatBRL(item.lineTotal)}</span>
                            </li>
                        ))}
                    </ul>
                    <div className="flex justify-between py-1.5 mt-1 text-[15px]">
                        <span>Entrega</span>
                        <span>{order.deliveryFee > 0 ? formatBRL(order.deliveryFee) : "grátis"}</span>
                    </div>
                    <div className="flex justify-between font-bold text-xl pt-2.5 border-t-[1.5px] border-jp-paper-ink">
                        <span>Total</span>
                        <span>{formatBRL(order.total)}</span>
                    </div>
                    <dl className="mt-4 space-y-2 text-[15px]">
                        {order.paymentMethod && (
                            <div>
                                <dt className="text-jp-paper-muted">Pagamento</dt>
                                <dd className="font-semibold">
                                    {paymentLabel(order.paymentMethod)}
                                    {order.changeFor ? ` (troco para ${formatBRL(order.changeFor)})` : ""}
                                </dd>
                            </div>
                        )}
                        {where && (
                            <div>
                                <dt className="text-jp-paper-muted">Entrega em</dt>
                                <dd className="font-semibold">{where}</dd>
                            </div>
                        )}
                    </dl>
                </section>

                <Link
                    href="/"
                    className="jp-tap mt-6 w-full min-h-[48px] flex items-center justify-center rounded-xl border-[1.5px] border-[#b3a797] font-semibold"
                >
                    Voltar ao cardápio
                </Link>
            </div>
        </div>
    )
}
