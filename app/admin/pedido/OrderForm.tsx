"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import { ArrowLeft, Lock, MapPin, X } from "lucide-react"
import AddressAutocomplete from "@/app/components/AddressAutocomplete"
import type { Catalog } from "@/lib/catalog"
import { formatBRL, paymentLabel, type PaymentMethod } from "@/lib/domain/format"
import { paidWith, paymentText as paymentParts } from "@/lib/domain/payment"
import { DELIVERY_FEE, FREE_DELIVERY_FROM } from "@/lib/domain/pricing"
import { matchesQuery } from "@/lib/domain/search"
import { ACTIVE_STAGES, type Stage } from "@/lib/domain/stage"
import type { ParsedAddress } from "@/lib/maps/parsePlace"
import type { QueueOrder } from "@/lib/orders/types"
import { useNotice } from "../AdminShell"
import { UndoToast } from "../UndoToast"
import { DeleteOrderButton } from "../components/DeleteOrderButton"
import { VoiceOrder } from "./VoiceOrder"
import type { VoiceResult } from "@/lib/voice/validate"
import { useQueue } from "../QueueProvider"
import { LastAddresses, type LastAddressOption } from "./LastAddresses"
import { FlavorGrid, FlavorList, FlavorResults } from "./FlavorGrid"
import { OrderLines } from "./OrderLines"
import { applyVoiceResult, bumpAdded, undoVoiceAttempt, type VoiceAdded, type VoiceField } from "./voiceApply"
import {
  EMPTY_FORM,
  formReducer,
  formStatus,
  fromQueueOrder,
  lineKey,
  addressFields,
  joinAddress,
  keepPlaceForText,
  phoneDigits,
  placeFields,
  shouldLookupPhone,
  toOrderInput,
  type FormState,
  type KnownCustomer,
} from "./orderFormState"

type Props = {
  catalog: Catalog
  initial: FormState
  editing: { id: number; number: number; stage: Stage } | null
  /** Há chave do Gemini no servidor: mostra "Falar pedido". */
  voiceEnabled?: boolean
  /** Conversa do WhatsApp de onde o pedido veio: salvar lança por ela, e ela se encerra. */
  conversation?: { id: number; seen: number; seq: number } | null
  /** Print do atalho de onde o pedido veio: salvar lança por ele, e ele sai da faixa. */
  heldId?: number | null
  /** Recado no topo da tela: o que falta no print. */
  note?: string | null
  /** Falta o endereço no print: os dos últimos pedidos com esse nome, para usar com um toque. */
  lastAddresses?: LastAddressOption[]
}

type Customer = KnownCustomer
type Lookup = { digits: string; status: "loading" | "found" | "none" | "error"; data: Customer | null }

const TAB_LABELS: Record<string, string> = {
  salgados: "Salgados",
  especial: "Especial",
  gourmet: "Gourmet",
  doce: "Doce",
  bebidas: "Bebidas",
}
const PAYMENTS: PaymentMethod[] = ["PIX", "DINHEIRO", "CARTAO"]
const CHANGE_OPTIONS = [20, 50, 100]
const SAVE_TIMEOUT_MS = 15_000
const MAX_RESULTS = 8
const LOOKUP_DEBOUNCE_MS = 300

const moneyText = (value: number | null | undefined) => (value ? String(value).replace(".", ",") : "")

const sectionTitle = "text-[13px] font-bold uppercase tracking-wider text-stone-400"
const field =
  "min-h-[52px] w-full rounded-xl border border-stone-700 bg-stone-900 px-3.5 text-[18px] text-stone-50 placeholder:text-stone-400 disabled:opacity-60"
const choice = (on: boolean) =>
  on ? "border-orange-500 bg-orange-500 text-stone-900" : "border-stone-700 bg-stone-900 text-stone-50"
const chip = (on: boolean) =>
  on ? "border-orange-300 bg-orange-300 text-stone-900" : "border-stone-700 bg-stone-900 text-stone-50"

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown }
    if (typeof body.error === "string" && body.error) return body.error
  } catch {}
  return "Não deu certo. Tente de novo"
}

// Com o teclado do iPhone aberto, o Safari não encolhe a página: o que está preso embaixo fica
// atrás do teclado. A altura que o teclado tampa sai do visualViewport.
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop
      // Menos que isso é a barra do Safari mexendo, não teclado.
      setInset(covered > 120 ? Math.round(covered) : 0)
    }
    update()
    vv.addEventListener("resize", update)
    vv.addEventListener("scroll", update)
    return () => {
      vv.removeEventListener("resize", update)
      vv.removeEventListener("scroll", update)
    }
  }, [])
  return inset
}

function parseMoney(text: string): number | null {
  const value = Number(text.replace(/[^\d,.]/g, "").replace(",", "."))
  return Number.isFinite(value) && value > 0 ? value : null
}

// Conteúdo do espaço reservado embaixo do telefone. Sempre da mesma altura (a do pai), achando o
// cliente ou não, para nada abaixo mudar de lugar quando a resposta chega.
function CustomerSlot({
  lookup,
  addressText,
  onUse,
}: {
  lookup: Lookup | null
  addressText: string
  onUse: (c: Customer) => void
}) {
  const quiet = "flex h-full items-center px-1 text-[15px] text-stone-400"
  if (!lookup || lookup.status === "loading") return <p className={quiet}>Procurando cliente…</p>
  if (lookup.status === "none") return <p className={quiet}>Cliente novo</p>
  if (lookup.status === "error" || !lookup.data) return null
  const c = lookup.data
  if (c.address === addressText) {
    return <p className={`${quiet} text-sky-300`}>Endereço de {c.name ?? "cliente"} já está no pedido</p>
  }
  return (
    <div className="flex h-full items-center gap-2.5 rounded-xl border border-sky-700 bg-sky-950 px-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-[15px] font-bold text-sky-100">Já pediu antes{c.name ? `: ${c.name}` : ""}</span>
        <span className="truncate text-[14px] text-sky-200">
          {c.address}
          {c.neighborhood ? ` · ${c.neighborhood}` : ""}
        </span>
      </div>
      <button
        type="button"
        onClick={() => onUse(c)}
        className="ml-auto min-h-[48px] shrink-0 rounded-xl bg-sky-400 px-4 text-[16px] font-extrabold text-sky-950"
      >
        Usar
      </button>
    </div>
  )
}

export function OrderForm({ catalog, initial, editing, voiceEnabled = false, conversation = null, heldId = null, note = null, lastAddresses = [] }: Props) {
  const router = useRouter()
  const { upsert, removeHeld } = useQueue()
  const { showNotice } = useNotice()
  // "Desfazer" depois de escolher uma sugestão de endereço: o texto que estava digitado antes.
  const [addressUndo, setAddressUndo] = useState<{ key: number; street: string; number: string } | null>(null)
  // Campos que a voz preencheu: ficam com um contorno até a pessoa mexer neles.
  const [voiceFilled, setVoiceFilled] = useState<Set<VoiceField>>(new Set())
  // Quanto a última tentativa da voz somou em cada linha: "Entender de novo" tira isso antes de pôr a nova.
  const voiceAdded = useRef<VoiceAdded>({})
  // Muda em "Zerar": o card da voz começa do zero (some o áudio guardado).
  const [voiceKey, setVoiceKey] = useState(0)
  const fromVoice = (f: VoiceField) => (voiceFilled.has(f) ? " ring-2 ring-sky-500/70" : "")
  const touchedField = (f: VoiceField) =>
    voiceFilled.has(f) &&
    setVoiceFilled((prev) => {
      const next = new Set(prev)
      next.delete(f)
      return next
    })
  const [state, dispatch] = useReducer(formReducer, initial)
  // Etapa do pedido em edição; pode mudar quando a versão atual chega do servidor (abaixo).
  const [stage, setStage] = useState<Stage | null>(editing?.stage ?? null)
  const [closed, setClosed] = useState(false)
  const status = formStatus(state, catalog, stage)
  const locked = stage === "OUT"
  const keyboard = useKeyboardInset()
  const footerRef = useRef<HTMLDivElement>(null)

  // O Safari rola o campo para cima do teclado, mas não sabe do rodapé preso logo acima dele.
  useEffect(() => {
    if (keyboard === 0) return
    const reveal = () => {
      const el = document.activeElement
      const vv = window.visualViewport
      if (!(el instanceof HTMLElement) || el === document.body || !vv || !footerRef.current) return
      const visibleBottom = vv.offsetTop + vv.height - footerRef.current.offsetHeight - 8
      const { bottom } = el.getBoundingClientRect()
      if (bottom > visibleBottom) window.scrollBy(0, bottom - visibleBottom)
    }
    reveal()
    const onFocus = () => setTimeout(reveal, 50)
    document.addEventListener("focusin", onFocus)
    return () => document.removeEventListener("focusin", onFocus)
  }, [keyboard])

  const [query, setQuery] = useState("")
  const tabs = useMemo(() => {
    const seen: { slug: string; label: string }[] = []
    for (const p of catalog.products) {
      if (!seen.some((t) => t.slug === p.categorySlug)) {
        seen.push({ slug: p.categorySlug, label: TAB_LABELS[p.categorySlug] ?? p.categoryName })
      }
    }
    return seen
  }, [catalog.products])
  const [tab, setTab] = useState(tabs[0]?.slug ?? "")

  const counts = useMemo(() => {
    const map = new Map<number, number>()
    for (const l of state.lines) map.set(l.productId, (map.get(l.productId) ?? 0) + l.quantity)
    return map
  }, [state.lines])

  const results = useMemo(
    () =>
      query.trim() === ""
        ? []
        : catalog.products
            .filter((p) => matchesQuery(p.name, query))
            // Nome mais curto primeiro: "queijo" mostra Mussarela antes de "Frango c/ Mussarela".
            .sort((a, b) => a.name.length - b.name.length)
            .slice(0, MAX_RESULTS),
    [catalog.products, query]
  )
  const tabProducts = catalog.products.filter((p) => p.categorySlug === tab)
  const gridProducts = tabProducts.filter((p) => p.gridRow !== null)
  const listProducts = tabProducts.filter((p) => p.gridRow === null)

  // Cliente conhecido: procura enquanto a pessoa ainda está no telefone (10+ dígitos, com uma pausa),
  // e o espaço do aviso já fica reservado, para a resposta não empurrar a grade de sabores.
  const digits = phoneDigits(state.customerPhone)
  const wantsLookup = !locked && shouldLookupPhone(digits)
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const latestDigits = useRef(digits)
  latestDigits.current = digits
  const requested = useRef<string | null>(null)

  const runLookup = useCallback(async (d: string) => {
    if (requested.current === d) return
    requested.current = d
    setLookup({ digits: d, status: "loading", data: null })
    try {
      const res = await fetch(`/api/admin/customers?phone=${d}`, { cache: "no-store" })
      if (!res.ok) throw new Error(`customers ${res.status}`)
      const body = (await res.json()) as { customer: Customer | null }
      if (latestDigits.current !== d) {
        // A pessoa já mudou o número: a resposta não serve, e voltar a este número pergunta de novo.
        if (requested.current === d) requested.current = null
        return
      }
      setLookup({ digits: d, status: body.customer ? "found" : "none", data: body.customer })
    } catch {
      // Sem conexão: a sugestão de cliente é só uma ajuda; o próximo toque fora do campo tenta de novo.
      if (requested.current === d) requested.current = null
      if (latestDigits.current === d) setLookup({ digits: d, status: "error", data: null })
    }
  }, [])

  useEffect(() => {
    if (!wantsLookup) return
    const timer = setTimeout(() => void runLookup(digits), LOOKUP_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [digits, wantsLookup, runLookup])

  const current = lookup && lookup.digits === digits ? lookup : null

  const [otherChange, setOtherChange] = useState(
    initial.changeFor !== null && !CHANGE_OPTIONS.includes(initial.changeFor)
  )
  const [otherText, setOtherText] = useState(otherChange && initial.changeFor ? String(initial.changeFor).replace(".", ",") : "")

  const [splitText, setSplitText] = useState(moneyText(initial.split?.amount))

  // A tela pode abrir com uma cópia de até 30 s atrás (cache do Next). Busca o pedido de novo e,
  // se a pessoa ainda não mexeu em nada, troca pela versão atual: salvar não apaga a edição de
  // outro celular.
  const latestState = useRef(state)
  latestState.current = state
  useEffect(() => {
    if (!editing) return
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch(`/api/admin/orders/${editing.id}`, { cache: "no-store" })
        if (!res.ok) return
        const { order } = (await res.json()) as { order: QueueOrder }
        if (cancelled) return
        if (!ACTIVE_STAGES.includes(order.stage)) return setClosed(true)
        if (latestState.current !== initial) return
        const fresh = fromQueueOrder(order)
        dispatch({ type: "set", patch: fresh })
        setStage(order.stage)
        const other = fresh.changeFor !== null && !CHANGE_OPTIONS.includes(fresh.changeFor)
        setOtherChange(other)
        setOtherText(other && fresh.changeFor ? String(fresh.changeFor).replace(".", ",") : "")
        setSplitText(moneyText(fresh.split?.amount))
      } catch {
        // Sem conexão: fica a versão que a tela abriu.
      }
    })()
    return () => {
      cancelled = true
    }
    // Só ao abrir a tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const touched =
    state.lines.length > 0 ||
    state.customerPhone.trim() !== "" ||
    state.customerName.trim() !== "" ||
    state.addressText.trim() !== "" ||
    state.addressNumber.trim() !== "" ||
    state.note.trim() !== ""

  const fillFromCustomer = (c: Customer) => {
    // O endereço passa a ser o do cliente: "Entender de novo" não pode apagá-lo.
    touchedField("address")
    touchedField("pickup")
    dispatch({ type: "useCustomer", customer: c })
  }

  const reset = () => {
    dispatch({ type: "set", patch: EMPTY_FORM })
    setQuery("")
    setLookup(null)
    requested.current = null
    setOtherChange(false)
    setOtherText("")
    setVoiceFilled(new Set())
    voiceAdded.current = {}
    setVoiceKey((k) => k + 1)
    setError(null)
  }

  const save = async () => {
    // A ref barra o segundo toque antes mesmo de o botão desligar na tela.
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError(null)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), SAVE_TIMEOUT_MS)
    try {
      let res: Response
      try {
        const input = toOrderInput(state)
        const [url, body] = conversation
          ? [`/api/admin/whatsapp/${conversation.id}`, { action: "launch", seen: conversation.seen, seq: conversation.seq, order: input }]
          : heldId !== null
            ? [`/api/admin/atalho/${heldId}`, { action: "launch", order: input }]
            : [editing ? `/api/admin/orders/${editing.id}` : "/api/admin/orders", input]
        res = await fetch(url, {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        })
      } catch {
        throw new Error(
          controller.signal.aborted
            ? "Sem resposta. Confira na Fila se o pedido entrou antes de mandar de novo"
            : "Sem conexão – tente de novo"
        )
      }
      if (res.status === 401) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`
        return
      }
      if (!res.ok) throw new Error(await errorMessage(res))
      const { order } = (await res.json()) as { order: QueueOrder }
      upsert(order)
      if (heldId !== null) removeHeld(heldId)
      const draft = order.stage === "DRAFT"
      if (!editing) {
        showNotice(draft ? `Rascunho #${order.number} guardado` : `Pedido #${order.number} na fila`, order.id)
      } else {
        const queued = stage === "DRAFT" && order.stage === "QUEUED"
        showNotice(
          draft ? `Rascunho #${order.number} guardado` : queued ? `Pedido #${order.number} na fila` : `Pedido #${order.number} salvo`,
          null
        )
      }
      router.push("/admin")
      // Sem isso, abrir o mesmo pedido de novo em seguida mostraria a versão de antes (cache do Next).
      router.refresh()
      // savingRef fica ligado: a tela está saindo e não pode gravar de novo.
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não deu certo. Tente de novo")
      savingRef.current = false
      setSaving(false)
    } finally {
      clearTimeout(timer)
    }
  }

  const pickPayment = (m: PaymentMethod) => {
    touchedField("payment")
    // Tocar de novo na forma já escolhida não faz nada (antes apagava o "Pago" sem querer).
    if (state.paymentMethod === m) return
    dispatch({ type: "set", patch: { paymentMethod: m, split: null, changeFor: null, paid: false } })
    setSplitText("")
    setOtherChange(false)
    setOtherText("")
  }

  // Segunda forma: tocar de novo volta para uma só.
  const pickSplit = (method: PaymentMethod | null) => {
    touchedField("payment")
    const split = method ? { method, amount: parseMoney(splitText) ?? 0 } : null
    const cash = paidWith({ paymentMethod: state.paymentMethod, split, total: 0 }, "DINHEIRO")
    dispatch({ type: "set", patch: { split, paid: false, ...(cash ? {} : { changeFor: null }) } })
    if (!method) setSplitText("")
  }

  // Pedido por voz: itens entram sempre (somando em linhas iguais); campos só se ainda estão vazios.
  // "replace" (Entender de novo): antes desfaz o que a tentativa anterior pôs.
  const applyVoice = (r: VoiceResult, mode: "add" | "replace"): { addressApplied: boolean } => {
    const base = mode === "replace" ? undoVoiceAttempt(state, voiceAdded.current, voiceFilled) : state
    const out = applyVoiceResult(base, r, { locked })
    dispatch({ type: "set", patch: out.state })
    voiceAdded.current = out.added
    if (out.filled.includes("payment") || (mode === "replace" && voiceFilled.has("payment"))) {
      const other = out.state.changeFor !== null && !CHANGE_OPTIONS.includes(out.state.changeFor)
      setOtherChange(other)
      setOtherText(other && out.state.changeFor ? String(out.state.changeFor).replace(".", ",") : "")
      setSplitText(moneyText(out.state.split?.amount))
    }
    setVoiceFilled(new Set(out.filled))
    return { addressApplied: out.addressApplied }
  }
  // − / + / lixeira no card da voz: mexem na linha e na conta do que a voz pôs.
  const voiceLineQty = (line: { key: string; productId: number; extraIds: number[]; removals: string[] }, delta: 1 | -1) => {
    if (delta > 0) dispatch({ type: "addLine", productId: line.productId, quantity: 1, extraIds: line.extraIds, removals: line.removals })
    else dispatch({ type: "lineQty", key: line.key, delta })
    voiceAdded.current = bumpAdded(voiceAdded.current, line.key, delta)
  }
  const voiceLineRemove = (key: string) => {
    dispatch({ type: "removeLine", key })
    voiceAdded.current = bumpAdded(voiceAdded.current, key, -(voiceAdded.current[key] ?? 0))
  }
  // Sabor escolhido no card (sugestão, busca ou falado): entra na conta da tentativa.
  const voiceAddItem = (productId: number, quantity: number): string => {
    dispatch({ type: "addLine", productId, quantity, extraIds: [], removals: [] })
    const key = lineKey(productId, [])
    voiceAdded.current = bumpAdded(voiceAdded.current, key, quantity)
    return key
  }
  const voiceUndoItem = (key: string, quantity: number) => {
    dispatch({ type: "set", patch: { lines: undoVoiceAttempt(state, { [key]: quantity }, []).lines } })
    voiceAdded.current = bumpAdded(voiceAdded.current, key, -quantity)
  }
  // Endereço achado no mapa pela voz/print: "Rua X, 115" vira rua e número nos dois campos.
  const onVoicePlace = (place: ParsedAddress, text: string) =>
    dispatch({ type: "set", patch: { ...addressFields(text), place: { ...place, formattedAddress: text }, neighborhood: "" } })

  const onAddressText = (text: string) => {
    touchedField("address")
    // Endereço novo: o bairro guardado era do endereço de antes.
    dispatch({ type: "set", patch: { addressText: text, place: keepPlaceForText(state.place, joinAddress(text, state.addressNumber)), neighborhood: "" } })
    // Digitou depois de escolher: o "Desfazer" voltaria por cima do que acabou de digitar.
    setAddressUndo(null)
  }
  const onNumberText = (number: string) => {
    touchedField("address")
    // Número digitado depois de uma sugestão só da rua: o ponto da rua continua valendo.
    dispatch({ type: "set", patch: { addressNumber: number, place: keepPlaceForText(state.place, joinAddress(state.addressText, number)) } })
    setAddressUndo(null)
  }
  const onAddressPick = (place: ParsedAddress) => {
    touchedField("address")
    // No painel: rua num campo e número no outro, sem cidade e CEP.
    dispatch({ type: "set", patch: { ...placeFields(place, state.addressNumber), neighborhood: "" } })
    // Tocou na sugestão errada: "Desfazer" volta ao que estava digitado antes (state é o de antes da escolha).
    setAddressUndo({ key: Date.now(), street: state.addressText, number: state.addressNumber })
  }
  const onAddressClear = () => {
    touchedField("address")
    dispatch({ type: "set", patch: { addressText: "", addressNumber: "", place: null, neighborhood: "" } })
    setAddressUndo(null)
  }
  const missingNumber = !state.pickup && state.addressText.trim() !== "" && state.addressNumber.trim() === ""

  const itemCount = state.lines.reduce((s, l) => s + l.quantity, 0)
  const paymentText = state.paymentMethod
    ? [state.paymentMethod, ...(state.split ? [state.split.method] : [])].map(paymentLabel).join(" + ") + (state.paymentMethod === "PIX" && state.paid ? " (pago)" : "")
    : "pagamento depois"
  // Taxa de entrega: só no botão (nunca liga sozinha). Abaixo de R$ 30 aparece só a dica.
  const feeHint = !state.chargeDelivery && status.subtotal > 0 && status.subtotal < FREE_DELIVERY_FROM ? `abaixo de ${formatBRL(FREE_DELIVERY_FROM)}` : null
  const hasCash = paidWith({ ...state, total: status.total }, "DINHEIRO")
  const splitHint = !state.split
    ? null
    : state.split.amount <= 0
      ? `Escreva quanto vai ser em ${paymentLabel(state.split.method)}.`
      : state.split.amount >= status.total
        ? "Precisa ser menor que o total."
        : paymentParts({ ...state, total: status.total })
  const changeHint =
    !hasCash
      ? null
      : status.change !== null
        ? `Levar ${formatBRL(status.change)} de troco`
        : state.changeFor !== null
          ? `Valor menor que ${state.split ? "a parte em dinheiro" : "o total"}, confirmar com o cliente.`
          : otherChange
            ? null
            : "Cliente paga o valor certinho."
  const draftLabel = status.missing.length > 0
  const canSave = !saving && !closed && (touched || editing !== null)

  return (
    <div className="flex flex-col">
      <header className="flex items-center gap-3 border-b border-stone-800 p-4">
        <Link
          href={conversation ? `/admin/conversas/${conversation.id}` : "/admin"}
          aria-label="Voltar para a fila"
          className="flex h-12 w-12 items-center justify-center rounded-xl border border-stone-700 text-stone-50"
        >
          <ArrowLeft size={22} strokeWidth={2.2} aria-hidden="true" />
        </Link>
        <h1 className="text-[24px] font-extrabold">
          {editing ? (
            <>
              {stage === "DRAFT" ? "Completar" : "Editar"} <span className="font-semibold text-stone-400">#{editing.number}</span>
            </>
          ) : (
            "Novo pedido"
          )}
        </h1>
        {!editing && touched && (
          <button
            type="button"
            onClick={reset}
            className="ml-auto min-h-[48px] rounded-xl px-3 text-[16px] font-bold text-orange-300"
          >
            Zerar
          </button>
        )}
      </header>

      <main className="flex flex-col gap-6 p-4">
        {note && (
          <p role="note" className="rounded-xl border border-amber-600 bg-amber-950 px-3.5 py-3 text-[16px] font-bold text-amber-100">
            {note}
          </p>
        )}
        {!state.pickup && !closed && (
          <LastAddresses options={lastAddresses} current={joinAddress(state.addressText, state.addressNumber)} onUse={fillFromCustomer} />
        )}
        {closed && (
          <p role="alert" className="rounded-xl border border-red-800 bg-red-950 px-3.5 py-3 text-[16px] font-bold text-red-200">
            Esse pedido já foi encerrado e não pode mais ser editado.
          </p>
        )}
        {locked && (
          <p role="note" className="flex items-center gap-2 rounded-xl border border-sky-700 bg-sky-950 px-3.5 py-3 text-[16px] font-bold text-sky-100">
            <Lock size={18} aria-hidden="true" /> Pedido já saiu: só pagamento e observação
          </p>
        )}

        {!locked && !closed && (
          <VoiceOrder
            key={voiceKey}
            enabled={voiceEnabled}
            products={catalog.products}
            lines={state.lines}
            onApply={applyVoice}
            onLineQty={voiceLineQty}
            onLineRemove={voiceLineRemove}
            onAddItem={voiceAddItem}
            onUndoItem={voiceUndoItem}
            onUsePlace={onVoicePlace}
            onSetStreet={(street) => dispatch({ type: "set", patch: { addressText: street, place: null } })}
          />
        )}

        <section className="flex flex-col gap-2">
          <h2 className={sectionTitle}>Cliente (opcional)</h2>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[14px] text-stone-300">Telefone</span>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={state.customerPhone}
                onChange={(e) => {
                  dispatch({ type: "set", patch: { customerPhone: e.target.value } })
                  touchedField("customerPhone")
                }}
                // Reserva: número digitado e campo largado antes da pausa.
                onBlur={() => wantsLookup && void runLookup(digits)}
                disabled={locked}
                placeholder="(17) 9…"
                className={field + fromVoice("customerPhone")}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[14px] text-stone-300">Nome</span>
              <input
                type="text"
                autoComplete="off"
                autoCapitalize="words"
                value={state.customerName}
                onChange={(e) => {
                  dispatch({ type: "set", patch: { customerName: e.target.value } })
                  touchedField("customerName")
                }}
                disabled={locked}
                className={field + fromVoice("customerName")}
              />
            </label>
          </div>
          {wantsLookup && (
            <div className="h-16" aria-live="polite">
              <CustomerSlot lookup={current} addressText={joinAddress(state.addressText, state.addressNumber)} onUse={fillFromCustomer} />
            </div>
          )}
        </section>

        {!locked && (
          <section className="flex flex-col gap-2.5">
            <h2 className={sectionTitle}>Sabores · toque para somar</h2>
            <div className="relative">
              <input
                type="search"
                aria-label="Buscar sabor"
                enterKeyHint="search"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar: “fran cat”, “queijo”"
                className={`${field} min-h-[48px] pr-12 text-[17px]`}
              />
              {query !== "" && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Limpar busca"
                  className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-stone-300"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              )}
            </div>
            {query.trim() !== "" ? (
              <FlavorResults products={results} counts={counts} onAdd={(id) => dispatch({ type: "bump", productId: id, delta: 1 })} />
            ) : (
              <>
                <div role="group" aria-label="Grupos do cardápio" className="flex gap-1">
                  {tabs.map((t) => (
                    <button
                      key={t.slug}
                      type="button"
                      onClick={() => setTab(t.slug)}
                      aria-pressed={tab === t.slug}
                      className={`min-h-[44px] min-w-0 flex-auto rounded-full border px-1.5 text-[14px] font-bold ${
                        tab === t.slug ? "border-orange-500 bg-orange-500 text-stone-900" : "border-stone-700 text-stone-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                {gridProducts.length > 0 && (
                  <FlavorGrid products={gridProducts} counts={counts} onAdd={(id) => dispatch({ type: "bump", productId: id, delta: 1 })} />
                )}
                {listProducts.length > 0 && (
                  <FlavorList
                    products={listProducts}
                    counts={counts}
                    prefix={TAB_LABELS[tab]}
                    onAdd={(id) => dispatch({ type: "bump", productId: id, delta: 1 })}
                  />
                )}
              </>
            )}
          </section>
        )}

        <section className="flex flex-col gap-2">
          <h2 className={sectionTitle}>No pedido</h2>
          <OrderLines
            lines={state.lines}
            catalog={catalog}
            locked={locked}
            onQty={(key, delta) => dispatch({ type: "lineQty", key, delta })}
            onChangeExtra={(key, extraId, delta) => dispatch({ type: "changeExtra", key, extraId, delta })}
              onSetRemovals={(key, removals) => dispatch({ type: "setRemovals", key, removals })}
          />
        </section>

        <section className="flex flex-col gap-2">
          <h2 className={sectionTitle}>Entrega</h2>
          <div className={`grid grid-cols-2 gap-2 rounded-xl${fromVoice("pickup")}`}>
            {[
              { pickup: false, label: "Entregar" },
              { pickup: true, label: "Retirada no balcão" },
            ].map((m) => (
              <button
                key={m.label}
                type="button"
                onClick={() => {
                  touchedField("pickup")
                  dispatch({ type: "set", patch: { pickup: m.pickup } })
                }}
                aria-pressed={state.pickup === m.pickup}
                disabled={locked}
                className={`min-h-[52px] rounded-xl border-2 px-2 text-[16px] font-bold disabled:opacity-60 ${choice(state.pickup === m.pickup)}`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {!state.pickup && (
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-[1fr_5.5rem] gap-2">
                <label htmlFor="endereco" className="text-[14px] text-stone-300">
                  Endereço
                </label>
                <label htmlFor="numero" className={`text-[14px] ${missingNumber ? "font-bold text-amber-300" : "text-stone-300"}`}>
                  Nº
                </label>
                {locked ? (
                  <>
                    <input id="endereco" type="text" value={state.addressText} disabled className={field} />
                    <input id="numero" type="text" value={state.addressNumber} disabled className={field} />
                  </>
                ) : (
                  <>
                    <AddressAutocomplete
                      id="endereco"
                      value={state.addressText}
                      onChange={onAddressText}
                      onSelect={onAddressPick}
                      onClear={onAddressClear}
                      placeholder="Rua"
                      autoComplete="off"
                      className={field + fromVoice("address")}
                    />
                    <input
                      id="numero"
                      type="text"
                      inputMode="numeric"
                      enterKeyHint="done"
                      autoComplete="off"
                      value={state.addressNumber}
                      onChange={(e) => onNumberText(e.target.value)}
                      placeholder={missingNumber ? "falta" : "115"}
                      aria-invalid={missingNumber}
                      className={
                        "min-h-[52px] w-full min-w-0 rounded-xl border px-2 text-center text-[18px] text-stone-50 " +
                        (missingNumber
                          ? "border-2 border-amber-500 bg-amber-950/60 placeholder:text-amber-300"
                          : "border-stone-700 bg-stone-900 placeholder:text-stone-500" + fromVoice("address"))
                      }
                    />
                  </>
                )}
              </div>
              {state.place && (
                <span
                  className={`flex items-center gap-1.5 text-[14px] font-semibold ${state.place.inCity ? "text-sky-300" : "text-orange-300"}`}
                >
                  <MapPin size={16} aria-hidden="true" />
                  {state.place.inCity
                    ? `Achado no mapa${state.place.neighborhood ? ` · bairro ${state.place.neighborhood}` : ""}`
                    : "Fora de José Bonifácio? Confirmar com o cliente"}
                </span>
              )}
            </div>
          )}
          <label className="mt-2 flex flex-col gap-1.5">
            <span className="text-[14px] text-stone-300">Observação</span>
            <input
              type="text"
              enterKeyHint="done"
              value={state.note}
              onChange={(e) => {
                dispatch({ type: "set", patch: { note: e.target.value } })
                touchedField("note")
              }}
              placeholder="Ex.: sem cebola, portão azul"
              className={field + fromVoice("note")}
            />
          </label>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className={sectionTitle}>Pagamento · pode ficar pra depois</h2>
          <div className={`grid grid-cols-3 gap-2 rounded-xl${fromVoice("payment")}`}>
            {PAYMENTS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => pickPayment(m)}
                aria-pressed={state.paymentMethod === m}
                className={`min-h-[52px] rounded-xl border-2 text-[16px] font-bold ${choice(state.paymentMethod === m)}`}
              >
                {paymentLabel(m)}
              </button>
            ))}
          </div>
          {state.paymentMethod && (
            <div className="flex flex-col gap-2">
              <span className="text-[14px] text-stone-300">Uma parte em outra forma?</span>
              <div className="flex flex-wrap items-center gap-2">
                {PAYMENTS.filter((m) => m !== state.paymentMethod).map((m) => {
                  const on = state.split?.method === m
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => pickSplit(on ? null : m)}
                      aria-pressed={on}
                      className={`min-h-[48px] rounded-xl border px-4 text-[14px] font-bold ${chip(on)}`}
                    >
                      {paymentLabel(m)}
                    </button>
                  )
                })}
                {state.split && (
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Quanto em ${paymentLabel(state.split.method)}`}
                    value={splitText}
                    onChange={(e) => {
                      setSplitText(e.target.value)
                      dispatch({ type: "set", patch: { split: { method: state.split!.method, amount: parseMoney(e.target.value) ?? 0 } } })
                    }}
                    placeholder="R$"
                    className={`${field} max-w-[120px]`}
                  />
                )}
              </div>
              {splitHint && <span className="text-[15px] font-bold text-orange-300">{splitHint}</span>}
            </div>
          )}
          {state.paymentMethod === "PIX" && !state.split && (
            <button
              type="button"
              onClick={() => dispatch({ type: "set", patch: { paid: !state.paid } })}
              aria-pressed={state.paid}
              className={`min-h-[48px] self-start rounded-xl border px-4 text-[16px] font-bold ${
                state.paid ? "border-sky-400 bg-sky-400 text-sky-950" : "border-stone-600 text-stone-200"
              }`}
            >
              {state.paid ? "Pago (Pix recebido)" : "Já pagou?"}
            </button>
          )}
          {hasCash && (
            <div className="flex flex-col gap-2">
              <span className="text-[14px] text-stone-300">Troco para quanto?</span>
              <div className="grid grid-cols-5 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    dispatch({ type: "set", patch: { changeFor: null } })
                    setOtherChange(false)
                  }}
                  aria-pressed={!otherChange && state.changeFor === null}
                  className={`min-h-[48px] rounded-xl border px-1 text-[14px] font-bold leading-tight ${chip(!otherChange && state.changeFor === null)}`}
                >
                  Sem troco
                </button>
                {CHANGE_OPTIONS.map((v) => {
                  const on = !otherChange && state.changeFor === v
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        dispatch({ type: "set", patch: { changeFor: on ? null : v } })
                        setOtherChange(false)
                      }}
                      aria-pressed={on}
                      className={`min-h-[48px] rounded-xl border px-1 text-[14px] font-bold ${chip(on)}`}
                    >
                      R$ {v}
                    </button>
                  )
                })}
                <button
                  type="button"
                  onClick={() => {
                    setOtherChange(true)
                    dispatch({ type: "set", patch: { changeFor: parseMoney(otherText) } })
                  }}
                  aria-pressed={otherChange}
                  className={`min-h-[48px] rounded-xl border px-1 text-[14px] font-bold ${chip(otherChange)}`}
                >
                  Outro
                </button>
              </div>
              {otherChange && (
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Troco para quanto (outro valor)"
                  autoFocus
                  value={otherText}
                  onChange={(e) => {
                    setOtherText(e.target.value)
                    dispatch({ type: "set", patch: { changeFor: parseMoney(e.target.value) } })
                  }}
                  placeholder="R$"
                  className={`${field} max-w-[180px]`}
                />
              )}
              {changeHint && <span className="text-[15px] font-bold text-orange-300">{changeHint}</span>}
            </div>
          )}
        </section>

        {editing && (
          // Longe do "Mandar pra fila" (que fica no rodapé): só no fim da tela, depois de tudo.
          <section className="mt-6 border-t border-stone-800 pt-6">
            <DeleteOrderButton id={editing.id} number={editing.number} variant="full" />
          </section>
        )}
      </main>

      {/* Espaço para o fim do formulário não ficar atrás do rodapé (e do teclado, quando aberto). */}
      <div aria-hidden="true" className="shrink-0" style={{ height: keyboard > 0 ? keyboard + 140 : 210 }} />

      <div
        ref={footerRef}
        className="fixed inset-x-0 z-30 border-t border-stone-800 bg-stone-950 px-4 pt-2.5"
        style={{
          // Nesta tela a barra de abas do painel some (como no rascunho): o rodapé fica no pé da tela
          // ou logo acima do teclado.
          bottom: keyboard,
          paddingBottom: keyboard > 0 ? 10 : "calc(12px + env(safe-area-inset-bottom))",
        }}
      >
        <div className="mx-auto flex max-w-xl flex-col gap-1.5">
          {error && (
            <p role="alert" className="rounded-lg bg-red-950 px-3 py-2 text-[16px] font-bold text-red-200">
              {error}
            </p>
          )}
          <div className="flex items-end justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <span className="text-[15px] text-stone-300">
                {itemCount} {itemCount === 1 ? "item" : "itens"} · {paymentText}
              </span>
              {state.pickup && keyboard === 0 && <span className="text-[13px] text-stone-400">Retirada no balcão: sem taxa</span>}
            </div>
            <span className="text-[24px] font-extrabold leading-none tabular-nums">{formatBRL(status.total)}</span>
          </div>
          {!state.pickup && keyboard === 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => dispatch({ type: "set", patch: { chargeDelivery: !state.chargeDelivery } })}
                aria-pressed={state.chargeDelivery}
                disabled={locked}
                className={`flex min-h-[44px] items-center gap-2 rounded-xl border-2 px-3 text-[15px] font-bold disabled:opacity-60 ${
                  state.chargeDelivery ? "border-sky-400 bg-sky-950 text-sky-100" : "border-stone-700 text-stone-300"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 items-center justify-center rounded border-2 text-[13px] leading-none ${
                    state.chargeDelivery ? "border-sky-300 bg-sky-400 text-sky-950" : "border-stone-500"
                  }`}
                >
                  {state.chargeDelivery ? "✓" : ""}
                </span>
                Taxa de entrega {formatBRL(DELIVERY_FEE)}
              </button>
              {feeHint && <span className="text-[13px] text-amber-300">{feeHint}</span>}
            </div>
          )}
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            className={`flex min-h-[60px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[20px] font-extrabold disabled:opacity-60 ${
              draftLabel ? "border border-stone-600 bg-stone-800 text-stone-50" : "bg-orange-500 text-stone-900"
            }`}
          >
            {saving ? "Salvando…" : status.label}
            {draftLabel && !saving && (
              <span className="text-[14px] font-bold text-orange-300">Falta: {status.missing.join(" e ")}</span>
            )}
          </button>
        </div>
      </div>

      {addressUndo && (
        // O aviso fica logo acima do rodapé desta tela (e do teclado, quando aberto).
        <div style={{ ["--admin-bottom" as string]: `${keyboard + (footerRef.current?.offsetHeight ?? 140)}px` }}>
          <UndoToast
            key={addressUndo.key}
            message="Endereço trocado"
            onUndo={() => dispatch({ type: "set", patch: { addressText: addressUndo.street, addressNumber: addressUndo.number, place: null, neighborhood: "" } })}
            onClose={() => setAddressUndo(null)}
          />
        </div>
      )}
    </div>
  )
}
