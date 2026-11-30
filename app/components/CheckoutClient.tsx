"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { toast } from "react-toastify"
import { ArrowLeft, CheckCircle2, Minus, Plus, Trash2 } from "lucide-react"
import { useCart, type CartExtra, type CartItem } from "../context/CartContext"
import AddressAutocomplete from "./AddressAutocomplete"
import { CheckoutExtras } from "./CheckoutExtras"
import { SHOP_WHATSAPP } from "@/lib/config"
import { formatBRL, paymentLabel, type PaymentMethod } from "@/lib/domain/format"
import { priceOrder } from "@/lib/domain/pricing"
import { normalizePhoneBR, waLink } from "@/lib/domain/whatsapp"
import type { ParsedAddress } from "@/lib/maps/parsePlace"
import { applySuggestion, shouldKeepPlace } from "@/lib/maps/suggestion"

export type CheckoutProduct = { id: number; name: string; price: number; allowExtras: boolean }

interface CheckoutClientProps {
    products: CheckoutProduct[]
    availableExtras: CartExtra[]
    storeOpen: boolean
}

// Confirmação do último pedido: volta a aparecer se o cliente recarregar ou voltar do WhatsApp.
const LAST_ORDER_KEY = "jp_last_order"

type LastOrder = {
    number: number
    items: { name: string; quantity: number; extras: string[]; lineTotal: number }[]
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
    `w-full min-h-[48px] border rounded-lg px-3 text-base text-stone-900 bg-white placeholder:text-stone-400 focus:outline-none focus:ring-2 ${invalid ? "border-red-500 focus:ring-red-500" : "border-stone-300 focus:ring-orange-500"}`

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
    const { cart, ready, clearCart, removeFromCart, updateQuantity, updateItemExtras } = useCart()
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
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null)
    const [changeFor, setChangeFor] = useState("")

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
        setLastOrderChecked(true)
    }, [])

    const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
    const extraById = useMemo(() => new Map(availableExtras.map((e) => [e.id, e])), [availableExtras])

    // Linhas com preço e acréscimos atuais do cadastro (o servidor recalcula de qualquer jeito).
    const lines = useMemo(
        () =>
            cart.flatMap((item) => {
                const product = productById.get(item.id)
                if (!product) return []
                // Acréscimo guardado num produto que não aceita (doce, bebida) não vai: o servidor recusaria.
                const extras = product.allowExtras ? (item.extras ?? []).flatMap((e) => extraById.get(e.id) ?? []) : []
                const unit = product.price + extras.reduce((s, e) => s + e.price, 0)
                return [{ item, product, extras, lineTotal: unit * item.quantity }]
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
            focusFirstError(found)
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

    if (!ready || !lastOrderChecked) return <div className="min-h-screen" aria-busy="true" />

    if (lines.length === 0) {
        if (lastOrder) return <OrderReceived order={lastOrder} />
        return (
            <div className="min-h-screen flex flex-col items-center justify-center px-4 text-center">
                <h2 className="text-2xl font-bold">Seu carrinho está vazio</h2>
                <Link
                    href="/"
                    className="mt-4 min-h-[48px] inline-flex items-center bg-orange-600 text-white font-bold px-6 rounded-lg"
                >
                    Ver o cardápio
                </Link>
            </div>
        )
    }

    return (
        <div className="max-w-2xl mx-auto px-4 pt-3 pb-10 min-h-screen">
            <header className="mb-4">
                <Link href="/" className="inline-flex items-center gap-2 font-bold min-h-[44px] pr-3">
                    <ArrowLeft aria-hidden /> Voltar ao cardápio
                </Link>
                <h1 className="text-2xl font-bold mt-1">Seu pedido</h1>
            </header>

            {!storeOpen && (
                <div role="status" className="bg-red-600 text-white font-bold rounded-lg px-4 py-3 mb-4">
                    Fechado agora. Dá para conferir o carrinho, mas os pedidos estão pausados.
                </div>
            )}

            <section className="bg-white p-4 rounded-lg shadow mb-4 text-stone-900" aria-labelledby="cart-title">
                <h2 id="cart-title" className="font-bold text-lg mb-1">
                    Itens
                </h2>
                {lines.map((line) => (
                    <CartLine
                        key={line.item.internalId}
                        item={line.item}
                        name={line.product.name}
                        extras={line.extras}
                        lineTotal={line.lineTotal}
                        allowExtras={line.product.allowExtras && availableExtras.length > 0}
                        availableExtras={availableExtras}
                        onQuantity={(q) => updateQuantity(line.item.internalId!, q)}
                        onRemove={() => removeFromCart(line.item.internalId!)}
                        onUpdateExtras={updateItemExtras}
                    />
                ))}
                <div className="mt-3 pt-3 border-t border-stone-200 space-y-1">
                    <div className="flex justify-between text-stone-700">
                        <span>Itens</span>
                        <span>{formatBRL(prices.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-stone-700">
                        <span>Entrega</span>
                        <span>{prices.deliveryFee > 0 ? formatBRL(prices.deliveryFee) : "grátis"}</span>
                    </div>
                    <div className="flex justify-between font-bold text-xl pt-1">
                        <span>Total</span>
                        <span>{formatBRL(prices.total)}</span>
                    </div>
                </div>
            </section>

            <section className="bg-white p-4 rounded-lg shadow mb-4 text-stone-900 space-y-4" aria-labelledby="you-title">
                <h2 id="you-title" className="font-bold text-lg">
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

            <section className="bg-white p-4 rounded-lg shadow mb-4 text-stone-900 space-y-4" aria-labelledby="address-title">
                <div>
                    <h2 id="address-title" className="font-bold text-lg">
                        Endereço de entrega
                    </h2>
                    <p className="text-sm text-stone-600">Entregamos só em José Bonifácio.</p>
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
                            const filled = applySuggestion({ street, number, neighborhood }, parsed)
                            setStreet(filled.street)
                            setNumber(filled.number)
                            setNeighborhood(filled.neighborhood)
                            // Número digitado antes, diferente do da sugestão: o ponto da casa não vale.
                            setPlace(shouldKeepPlace(parsed, filled.number) ? parsed : null)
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

            <section className="bg-white p-4 rounded-lg shadow mb-4 text-stone-900" aria-labelledby="pay-title">
                <h2 id="pay-title" className="font-bold text-lg mb-2">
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
                            className={`min-h-[52px] rounded-lg border-2 font-semibold transition-colors ${paymentMethod === method
                                ? "border-green-600 bg-green-50 text-green-800"
                                : errors.paymentMethod
                                    ? "border-red-400 text-stone-800"
                                    : "border-stone-200 text-stone-800"
                                }`}
                        >
                            {paymentLabel(method)}
                        </button>
                    ))}
                </div>
                {errors.paymentMethod && (
                    <p id="paymentMethod-error" className="text-red-600 text-sm font-medium mt-1">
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
                <div ref={formErrorRef} role="alert" className="bg-red-50 border-2 border-red-500 text-red-700 font-semibold rounded-lg px-4 py-3 mb-4">
                    {formError}
                </div>
            )}

            <button
                type="button"
                onClick={handleFinish}
                disabled={sending || !storeOpen}
                className="w-full min-h-[56px] bg-green-600 hover:bg-green-700 disabled:bg-stone-500 text-white font-bold rounded-lg text-lg px-4 flex justify-between items-center"
            >
                <span>{!storeOpen ? "Fechado agora" : sending ? "Enviando..." : "Fazer pedido"}</span>
                <span>{formatBRL(prices.total)}</span>
            </button>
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
            <label htmlFor={id} className="block mb-1 font-medium">
                {label} {optional && <span className="text-stone-500 font-normal text-sm">(opcional)</span>}
            </label>
            {children}
            {error && (
                <p id={`${id}-error`} className="text-red-600 text-sm font-medium mt-1">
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
    lineTotal: number
    allowExtras: boolean
    availableExtras: CartExtra[]
    onQuantity: (quantity: number) => void
    onRemove: () => void
    onUpdateExtras: (internalId: string, extras: CartExtra[]) => void
}

function CartLine({ item, name, extras, lineTotal, allowExtras, availableExtras, onQuantity, onRemove, onUpdateExtras }: CartLineProps) {
    const stepper = "w-11 h-11 flex items-center justify-center rounded-lg border border-stone-300 text-stone-800 disabled:opacity-40"
    return (
        <div className="border-b border-stone-200 py-3 last:border-0">
            <div className="flex justify-between gap-3">
                <div className="min-w-0">
                    <p className="font-bold">{name}</p>
                    {extras.length > 0 && (
                        <ul className="text-sm text-stone-700 mt-0.5">
                            {extras.map((e) => (
                                <li key={e.id}>
                                    + {e.name} ({formatBRL(e.price)})
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <p className="font-bold whitespace-nowrap">{formatBRL(lineTotal)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-2">
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        className={stepper}
                        onClick={() => onQuantity(item.quantity - 1)}
                        disabled={item.quantity <= 1}
                        aria-label={`Tirar um ${name}`}
                    >
                        <Minus size={18} />
                    </button>
                    <span className="w-8 text-center font-bold text-lg" aria-live="polite">
                        {item.quantity}
                    </span>
                    <button
                        type="button"
                        className={stepper}
                        onClick={() => onQuantity(item.quantity + 1)}
                        aria-label={`Mais um ${name}`}
                    >
                        <Plus size={18} />
                    </button>
                </div>
                {allowExtras && <CheckoutExtras cartItem={item} availableExtras={availableExtras} onUpdateExtras={onUpdateExtras} />}
                <button
                    type="button"
                    onClick={onRemove}
                    className="min-h-[44px] ml-auto inline-flex items-center gap-1 px-2 text-red-700 font-semibold text-sm"
                >
                    <Trash2 size={16} aria-hidden /> Remover
                </button>
            </div>
        </div>
    )
}

function OrderReceived({ order }: { order: LastOrder }) {
    const where = order.address ? (order.neighborhood ? `${order.address} - ${order.neighborhood}` : order.address) : null
    return (
        <div className="max-w-2xl mx-auto px-4 pt-6 pb-10 min-h-screen">
            <div className="text-center">
                <CheckCircle2 size={56} className="mx-auto text-green-500" aria-hidden />
                <h1 className="text-3xl font-bold mt-2">Pedido #{order.number} recebido!</h1>
                <p className="mt-2 text-stone-300">
                    Seu pedido já está na fila da cozinha. Toque no botão abaixo para mandar o pedido no WhatsApp da
                    pastelaria. É por lá que a gente fala com você.
                </p>
            </div>

            <a
                href={waLink(SHOP_WHATSAPP, order.message)}
                className="mt-5 w-full min-h-[60px] bg-green-600 hover:bg-green-700 active:bg-green-800 text-white font-bold text-xl rounded-lg flex items-center justify-center px-4"
            >
                Enviar no WhatsApp
            </a>

            <section className="bg-white p-4 rounded-lg shadow mt-5 text-stone-900" aria-labelledby="summary-title">
                <h2 id="summary-title" className="font-bold text-lg mb-1">
                    Resumo
                </h2>
                <ul>
                    {order.items.map((item, i) => (
                        <li key={i} className="flex justify-between gap-3 py-2 border-b border-stone-200 last:border-0">
                            <span>
                                <span className="font-semibold">
                                    {item.quantity}x {item.name}
                                </span>
                                {item.extras.map((e) => (
                                    <span key={e} className="block text-sm text-stone-700">
                                        + {e}
                                    </span>
                                ))}
                            </span>
                            <span className="whitespace-nowrap">{formatBRL(item.lineTotal)}</span>
                        </li>
                    ))}
                </ul>
                <div className="mt-2 pt-2 border-t border-stone-200 space-y-1">
                    <div className="flex justify-between text-stone-700">
                        <span>Entrega</span>
                        <span>{order.deliveryFee > 0 ? formatBRL(order.deliveryFee) : "grátis"}</span>
                    </div>
                    <div className="flex justify-between font-bold text-xl">
                        <span>Total</span>
                        <span>{formatBRL(order.total)}</span>
                    </div>
                </div>
                <dl className="mt-3 space-y-2 text-sm">
                    {order.paymentMethod && (
                        <div>
                            <dt className="font-semibold">Pagamento</dt>
                            <dd className="text-stone-700">
                                {paymentLabel(order.paymentMethod)}
                                {order.changeFor ? ` (troco para ${formatBRL(order.changeFor)})` : ""}
                            </dd>
                        </div>
                    )}
                    {where && (
                        <div>
                            <dt className="font-semibold">Entrega em</dt>
                            <dd className="text-stone-700">{where}</dd>
                        </div>
                    )}
                </dl>
            </section>

            <Link href="/" className="mt-5 w-full min-h-[48px] flex items-center justify-center font-bold text-stone-200 underline">
                Voltar ao cardápio
            </Link>
        </div>
    )
}
