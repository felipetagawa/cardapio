"use client"

import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Check, ImageIcon, Loader2, MapPin, Mic, MicOff, Minus, Plus, RotateCcw, Search, Square, Trash2, X } from "lucide-react"
import { matchesQuery } from "@/lib/domain/search"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import { findVoiceAddress, placeFromOption, streetCore, voicePlaceText, type AddressOption, type VoiceAddressMatch } from "@/lib/maps/voiceAddress"
import type { ParsedAddress } from "@/lib/maps/parsePlace"
import { useMapsLoader } from "@/lib/maps/useMapsLoader"
import type { StreetCheck, Suggestion, VoiceProblem, VoiceResult } from "@/lib/voice/validate"
import type { FormLine } from "./orderFormState"
import { limitPrints, shrinkPrint } from "./printImages"
import { voiceCardLines, type VoiceCardLine } from "./voiceApply"

const MAX_SECONDS = 60
const MAX_ITEM_SECONDS = 10
const MIN_BYTES = 1200
const MAX_SEARCH_RESULTS = 6
const MIME_CHOICES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]

type Props = {
  enabled: boolean
  products: { id: number; name: string }[]
  /** Linhas do formulário: o card mostra a quantidade atual de cada item que a voz pôs. */
  lines: FormLine[]
  /**
   * Põe itens e campos vazios no formulário. "replace" (Entender de novo) antes desfaz a tentativa
   * anterior. Devolve se o endereço ouvido entrou no campo.
   */
  onApply: (result: VoiceResult, mode: "add" | "replace") => { addressApplied: boolean }
  onLineQty: (line: VoiceCardLine, delta: 1 | -1) => void
  onLineRemove: (key: string) => void
  /** Põe um sabor escolhido no card; devolve a chave da linha (para o "Desfazer"). */
  onAddItem: (productId: number, quantity: number) => string
  onUndoItem: (key: string, quantity: number) => void
  onUsePlace: (place: ParsedAddress, text: string) => void
  /** Troca a rua do campo de endereço (rua corrigida, opção escolhida ou "desfazer"). */
  onSetStreet: (text: string) => void
}

type Phase = "idle" | "sending" | "done" | "error"
/** De onde veio o pedido: áudio gravado ou prints (já reduzidos). */
type OrderSource = { kind: "audio"; blob: Blob } | { kind: "print"; images: Blob[] }
/** Último áudio ou prints do pedido, só na memória da tela. `applied`: o resultado está no formulário. */
type LastInput = { source: OrderSource; applied: boolean }
type Resolved = { key: string; name: string; quantity: number }
type ItemNote = { message: string; suggestions: Suggestion[] }
/** Rua ouvida × lista de ruas da cidade. `current` é a que está no campo agora. */
type StreetState = { check: StreetCheck; heard: string; listed: string; options: string[]; number: string; current: string }

const withNumber = (street: string, number: string) => (number ? `${street}, ${number}` : street)
type AddressState = { status: "checking" } | VoiceAddressMatch | null

const PERMISSION_HELP =
  "O microfone está bloqueado. No iPhone: toque em “aA” na barra do Safari › Ajustes do Site › Microfone › Permitir (ou Ajustes › Safari › Microfone)."

function problemText(p: VoiceProblem): string {
  switch (p.kind) {
    case "unknownItem":
      return `Não temos “${p.heard}”.`
    case "unknownExtra":
      return `Acréscimo “${p.heard}” não vale para ${p.productName}: ficou de fora.`
    case "badQuantity":
      return `Quantidade estranha em “${p.heard}” (${p.quantity}): ponha à mão.`
    case "noItems":
      return "Não ouvi nenhum item."
    case "noAddress":
      return "Endereço não foi dito."
    case "noNumber":
      return "Não achei o número da casa."
    case "noPayment":
      return "Pagamento não foi dito."
    case "badChange":
      return "O troco não confere com o total: confira."
    case "badSplit":
      return "Duas formas de pagamento: confira quanto em cada."
    case "badPhone":
      return "Telefone incompleto: confira."
  }
}

// Grava um áudio do microfone. `onBlob` recebe o áudio quando a pessoa para (ou o tempo acaba).
function useRecorder(maxSeconds: number, onBlob: (blob: Blob) => void, onFail: (message: string) => void) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const recorder = useRef<MediaRecorder | null>(null)
  const cancelled = useRef(false)
  const tick = useRef<ReturnType<typeof setInterval> | null>(null)
  const handlers = useRef({ onBlob, onFail })
  handlers.current = { onBlob, onFail }

  useEffect(
    () => () => {
      if (tick.current) clearInterval(tick.current)
      const rec = recorder.current
      if (rec && rec.state !== "inactive") {
        cancelled.current = true
        rec.stop()
      }
    },
    []
  )

  async function start() {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      handlers.current.onFail("Este navegador não grava áudio. Preencha à mão.")
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ""
      handlers.current.onFail(name === "NotAllowedError" || name === "SecurityError" ? PERMISSION_HELP : "Não deu para abrir o microfone.")
      return
    }
    const mimeType = MIME_CHOICES.find((m) => MediaRecorder.isTypeSupported?.(m))
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    const chunks: Blob[] = []
    cancelled.current = false
    rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      if (tick.current) clearInterval(tick.current)
      tick.current = null
      setRecording(false)
      if (cancelled.current) return
      handlers.current.onBlob(new Blob(chunks, { type: (rec.mimeType || mimeType || "audio/mp4").split(";")[0] }))
    }
    recorder.current = rec
    rec.start()
    setSeconds(0)
    setRecording(true)
    const startedAt = Date.now()
    tick.current = setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000)
      setSeconds(s)
      if (s >= maxSeconds && rec.state === "recording") rec.stop()
    }, 250)
  }

  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop()
  }

  function cancel() {
    cancelled.current = true
    stop()
    setRecording(false)
  }

  return { recording, seconds, start, stop, cancel }
}

/** Manda o áudio para a rota e devolve o que ela entendeu. Erro já vem com o texto para a tela. */
async function postAudio(blob: Blob, mode: "order" | "item"): Promise<VoiceResult> {
  if (blob.size < MIN_BYTES) throw new Error("Não ouvi nada. Grave de novo, mais perto do celular.")
  const form = new FormData()
  const ext = blob.type.includes("webm") ? "webm" : blob.type.includes("ogg") ? "ogg" : "m4a"
  form.append("audio", blob, `pedido.${ext}`)
  if (mode === "item") form.append("mode", "item")
  return postForm("/api/admin/voice-order", form)
}

/** Prints (já reduzidos) para a rota irmã; a resposta é igual à da voz. */
function postPrints(images: Blob[]): Promise<VoiceResult> {
  const form = new FormData()
  images.forEach((img, i) => form.append("images", img, `print${i + 1}.${img.type === "image/png" ? "png" : "jpg"}`))
  return postForm("/api/admin/print-order", form)
}

const postSource = (source: OrderSource) => (source.kind === "audio" ? postAudio(source.blob, "order") : postPrints(source.images))

async function postForm(url: string, form: FormData): Promise<VoiceResult> {
  if (!navigator.onLine) throw new Error("Sem internet. Preencha à mão ou tente quando voltar.")
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 30_000)
  try {
    const res = await fetch(url, { method: "POST", body: form, signal: abort.signal })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "A voz não funcionou agora. Preencha à mão.")
    return data.result as VoiceResult
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new Error("Demorou demais. Tente de novo ou preencha à mão.")
    throw e instanceof Error ? e : new Error("A voz não funcionou agora.")
  } finally {
    clearTimeout(timer)
  }
}

const stepButton =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-sky-700 text-sky-100 active:bg-sky-900 disabled:border-stone-700 disabled:text-stone-600"
const smallAction =
  "flex min-h-[44px] items-center gap-1.5 rounded-lg border border-amber-500/70 px-3 text-[15px] font-bold text-amber-50 active:bg-amber-900 disabled:opacity-50"

// "Falar pedido": grava, manda para /api/admin/voice-order e mostra o que entendeu. Nunca manda o
// pedido para a fila: quem confere e toca em "Mandar pra fila" é o atendente.
export function VoiceOrder(props: Props) {
  const { enabled, products, lines } = props
  // O áudio volta da rede depois de alguns segundos: usa sempre as funções do formulário de agora.
  const live = useRef(props)
  live.current = props

  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<VoiceResult | null>(null)
  const [address, setAddress] = useState<AddressState>(null)
  const [street, setStreet] = useState<StreetState | null>(null)
  // Só a última conferência no mapa vale (trocar a rua no meio de uma conferência a descarta).
  const addressRun = useRef(0)
  const [lastInput, setLastInput] = useState<LastInput | null>(null)
  const [sendingKind, setSendingKind] = useState<OrderSource["kind"]>("audio")
  // Mais de 3 prints escolhidos: avisa que só os 3 primeiros foram lidos.
  const [notice, setNotice] = useState<string | null>(null)
  const filePicker = useRef<HTMLInputElement>(null)
  // Por aviso de "não temos" (índice em result.problems): o sabor que entrou, a busca, o áudio curto.
  const [resolved, setResolved] = useState<Map<number, Resolved>>(new Map())
  const [notes, setNotes] = useState<Map<number, ItemNote>>(new Map())
  const [searchAt, setSearchAt] = useState<number | null>(null)
  const [query, setQuery] = useState("")
  const [itemAt, setItemAt] = useState<number | null>(null)
  const [itemSending, setItemSending] = useState(false)
  const itemTarget = useRef<{ index: number; quantity: number } | null>(null)
  const { isLoaded: mapsLoaded } = useMapsLoader()

  const main = useRecorder(
    MAX_SECONDS,
    (blob) => {
      const source: OrderSource = { kind: "audio", blob }
      setLastInput({ source, applied: false })
      setNotice(null)
      void sendOrder(source, "add")
    },
    (message) => {
      setError(message)
      setPhase("error")
    }
  )
  const item = useRecorder(MAX_ITEM_SECONDS, (blob) => void sendItem(blob), (message) => {
    const t = itemTarget.current
    if (t) note(t.index, { message, suggestions: [] })
    setItemAt(null)
  })
  const busy = main.recording || item.recording || itemSending || phase === "sending"

  function note(index: number, value: ItemNote | null) {
    setNotes((prev) => {
      const next = new Map(prev)
      if (value) next.set(index, value)
      else next.delete(index)
      return next
    })
  }

  function closeCard() {
    setPhase("idle")
    setLastInput(null)
    setNotice(null)
  }

  // "Ler print": reduz as imagens aqui no celular e manda como um pedido, igual à voz.
  async function readPrints(list: FileList | null) {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("image/") || f.type === "")
    if (files.length === 0) return
    const { use, dropped } = limitPrints(files)
    setNotice(dropped > 0 ? `Escolheu ${files.length} prints: li só os ${use.length} primeiros.` : null)
    setError(null)
    setSendingKind("print")
    setPhase("sending")
    let images: Blob[]
    try {
      images = await Promise.all(use.map(shrinkPrint))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não deu para abrir o print.")
      setPhase("error")
      return
    }
    const source: OrderSource = { kind: "print", images }
    setLastInput({ source, applied: false })
    void sendOrder(source, "add")
  }

  async function sendOrder(source: OrderSource, mode: "add" | "replace") {
    setError(null)
    setSendingKind(source.kind)
    setPhase("sending")
    try {
      const r = await postSource(source)
      setResult(r)
      setResolved(new Map())
      setNotes(new Map())
      setSearchAt(null)
      setQuery("")
      setLastInput({ source, applied: true })
      setPhase("done")
      const { addressApplied } = live.current.onApply(r, mode)
      const a = r.address
      setStreet(
        addressApplied && a
          ? { check: a.streetCheck, heard: a.heardStreet, listed: a.street, options: a.streetOptions, number: a.number, current: a.street }
          : null
      )
      if (addressApplied && a) void checkAddress(a.street, a.number)
      else {
        addressRun.current++
        setAddress(null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "A voz não funcionou agora.")
      setPhase("error")
    }
  }

  function retry() {
    if (lastInput) void sendOrder(lastInput.source, lastInput.applied ? "replace" : "add")
  }

  function resolve(index: number, productId: number, name: string, quantity: number) {
    const key = live.current.onAddItem(productId, quantity)
    setResolved((prev) => new Map(prev).set(index, { key, name, quantity }))
    note(index, null)
    if (searchAt === index) {
      setSearchAt(null)
      setQuery("")
    }
  }

  function undoResolved(index: number) {
    const r = resolved.get(index)
    if (!r) return
    live.current.onUndoItem(r.key, r.quantity)
    setResolved((prev) => {
      const next = new Map(prev)
      next.delete(index)
      return next
    })
  }

  function startItem(index: number, quantity: number) {
    itemTarget.current = { index, quantity }
    setItemAt(index)
    setSearchAt(null)
    note(index, null)
    void item.start()
  }

  async function sendItem(blob: Blob) {
    const t = itemTarget.current
    if (!t) return
    setItemSending(true)
    try {
      const r = await postAudio(blob, "item")
      const found = r.items[0]
      if (found) {
        // Quantidade: a que foi ouvida no pedido, não a do áudio curto.
        resolve(t.index, found.productId, found.name, t.quantity)
      } else {
        const miss = r.problems.find((p): p is Extract<VoiceProblem, { kind: "unknownItem" }> => p.kind === "unknownItem")
        note(t.index, {
          message: miss ? `Também não temos “${miss.heard}”.` : "Não entendi o sabor. Fale de novo ou busque.",
          suggestions: miss?.suggestions ?? [],
        })
      }
    } catch (e) {
      note(t.index, { message: e instanceof Error ? e.message : "A voz não funcionou agora.", suggestions: [] })
    } finally {
      setItemSending(false)
      setItemAt(null)
    }
  }

  // Põe outra rua no campo (com o número ouvido) e confere de novo no mapa, quando o Google funciona.
  function pickStreet(name: string) {
    if (!street) return
    setStreet({ ...street, current: name })
    live.current.onSetStreet(name) // só a rua: o número continua no campo "Nº"
    void checkAddress(name, street.number)
  }

  async function checkAddress(street: string, number: string) {
    const run = ++addressRun.current
    if (!mapsLoaded) {
      setAddress({ status: "unavailable" })
      return
    }
    setAddress({ status: "checking" })
    const match = await findVoiceAddress(street, number)
    if (run !== addressRun.current) return
    setAddress(match)
    if (match.status === "good") live.current.onUsePlace(match.place, voicePlaceText(match.place, number))
  }

  async function pickOption(option: AddressOption) {
    const place = await placeFromOption(option.placeId)
    if (!place) return
    const number = result?.address?.number ?? ""
    live.current.onUsePlace(place, voicePlaceText(place, number))
    setAddress({ status: "good", place, option, options: [option] })
  }

  if (!enabled) {
    return (
      <div className="flex min-h-[56px] items-center gap-2.5 rounded-2xl border border-stone-800 px-4 text-[16px] font-semibold text-stone-500">
        <MicOff size={20} aria-hidden="true" /> Voz e print desligados
      </div>
    )
  }

  if (main.recording) {
    const { seconds } = main
    const left = MAX_SECONDS - seconds
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-red-800 bg-red-950/50 p-4" role="status">
        <div className="flex items-center gap-2.5 text-[18px] font-extrabold">
          <span className="h-3 w-3 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
          Gravando {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          <span className="ml-auto text-[14px] font-semibold text-stone-400">{left <= 10 ? `para em ${left} s` : "até 1 min"}</span>
        </div>
        <p className="text-[15px] text-stone-300">Fale os sabores, o endereço e o pagamento.</p>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <button type="button" onClick={main.stop} className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-orange-500 text-[18px] font-extrabold text-stone-900">
            <Square size={18} aria-hidden="true" /> Parar
          </button>
          <button type="button" onClick={main.cancel} className="min-h-[52px] rounded-xl border border-stone-600 px-4 text-[16px] font-bold text-stone-200">
            Cancelar
          </button>
        </div>
      </div>
    )
  }

  if (phase === "sending") {
    return (
      <div className="flex min-h-[56px] items-center gap-2.5 rounded-2xl border border-stone-700 px-4 text-[17px] font-bold text-stone-200" role="status">
        <Loader2 size={20} className="animate-spin" aria-hidden="true" /> {sendingKind === "print" ? "Lendo o print…" : "Entendendo…"}
      </div>
    )
  }

  const topButton =
    "flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-orange-500/70 px-2 text-[17px] font-extrabold text-orange-300 active:bg-orange-950 disabled:opacity-50"
  const button = (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => {
          setError(null)
          void main.start()
        }}
        disabled={busy}
        className={topButton}
      >
        <Mic size={22} aria-hidden="true" /> {phase === "done" ? "Falar mais" : "Falar pedido"}
      </button>
      <button type="button" onClick={() => filePicker.current?.click()} disabled={busy} className={topButton}>
        <ImageIcon size={22} aria-hidden="true" /> {phase === "done" ? "Ler mais print" : "Ler print"}
      </button>
      <input
        ref={filePicker}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void readPrints(e.target.files)
          e.target.value = "" // escolher o mesmo print de novo também funciona
        }}
      />
    </div>
  )

  const cardLines = result ? voiceCardLines(result.items) : []
  // O rodapé conta o pedido todo; o card, só o que veio da voz. A diferença aparece no card.
  const voiceKeys = new Set([...cardLines.map((l) => l.key), ...[...resolved.values()].map((r) => r.key)])
  const otherItems = lines.reduce((sum, l) => sum + (voiceKeys.has(l.key) ? 0 : l.quantity), 0)
  // Rua que não está na lista já tem aviso: o "não achei" do mapa seria repetido.
  const mapNone = address?.status === "none" && street?.check !== "none"
  const searchResults =
    query.trim() === ""
      ? []
      : products
          .filter((p) => matchesQuery(p.name, query))
          .sort((a, b) => a.name.length - b.name.length)
          .slice(0, MAX_SEARCH_RESULTS)

  const retryButton = lastInput && (lastInput.source.kind === "print" || lastInput.source.blob.size >= MIN_BYTES) && (
    <button
      type="button"
      onClick={retry}
      disabled={busy}
      className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-sky-600 px-3 text-[16px] font-bold text-sky-100 active:bg-sky-900 disabled:opacity-50"
    >
      <RotateCcw size={18} aria-hidden="true" /> Entender de novo
    </button>
  )

  return (
    <div className="flex flex-col gap-2.5">
      {button}
      {notice && <p className="px-1 text-[14px] font-semibold text-sky-300">{notice}</p>}
      {phase === "error" && error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-700 bg-amber-950 px-3.5 py-3 text-[16px] font-semibold text-amber-100">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
      {phase === "error" && retryButton}
      {phase === "done" && result && (
        <section aria-label="O que a voz entendeu" className="flex flex-col gap-2.5 rounded-2xl border border-sky-800 bg-sky-950/40 p-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[17px] font-extrabold text-sky-100">Entendi</h3>
            <button type="button" onClick={closeCard} aria-label="Fechar o resumo da voz" className="flex h-11 w-11 items-center justify-center rounded-lg text-stone-300">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {cardLines.length > 0 && (
            <ul className="flex flex-col gap-1.5" aria-label="Itens que a voz pôs">
              {cardLines.map((line) => {
                const quantity = lines.find((l) => l.key === line.key)?.quantity ?? 0
                return (
                  <li key={line.key} className="flex items-center gap-2">
                    <span className={`min-w-0 flex-1 text-[16px] font-semibold leading-tight ${quantity === 0 ? "text-stone-500 line-through" : "text-stone-50"}`}>
                      {line.name}
                      {line.removals.length > 0 && <span className={quantity === 0 ? "" : "text-red-300"}> · {line.removals.map((r) => `sem ${r.toLocaleLowerCase("pt-BR")}`).join(", ")}</span>}
                    </span>
                    <button type="button" onClick={() => props.onLineQty(line, -1)} disabled={quantity === 0} aria-label={`Tirar um ${line.name}`} className={stepButton}>
                      <Minus size={18} aria-hidden="true" />
                    </button>
                    <span className="w-7 text-center text-[18px] font-extrabold tabular-nums text-stone-50" aria-label={`${quantity} ${line.name}`}>
                      {quantity}
                    </span>
                    <button type="button" onClick={() => props.onLineQty(line, 1)} aria-label={`Pôr mais um ${line.name}`} className={stepButton}>
                      <Plus size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onLineRemove(line.key)}
                      disabled={quantity === 0}
                      aria-label={`Tirar ${line.name} do pedido`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-red-300 active:bg-red-950 disabled:text-stone-600"
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="text-[15px] text-stone-300">
            {result.pickup ? "Retirada no balcão" : result.address ? `Entrega: ${withNumber(street?.current ?? result.address.street, result.address.number)}` : "Entrega"}
            {result.paymentMethod && ` · ${result.split ? `${paymentLabel(result.split.method)} ${formatBRL(result.split.amount)} + ` : ""}${paymentLabel(result.paymentMethod)}${result.paid && !result.splitSaid ? " (pago)" : ""}${result.changeFor ? ` · troco p/ ${formatBRL(result.changeFor)}` : ""}`}
            {result.customerName && ` · ${result.customerName}`}
          </p>
          {otherItems > 0 && (
            <p className="text-[14px] text-stone-400">
              Mais {otherItems} {otherItems === 1 ? "item" : "itens"} no pedido, fora da voz.
            </p>
          )}
          {street && <StreetFix street={street} onUse={pickStreet} />}
          {result.transcript && <p className="text-[14px] italic leading-snug text-stone-400">“{result.transcript}”</p>}
          {retryButton}

          {(result.problems.length > 0 || address?.status === "weak" || mapNone) && (
            <ul className="flex flex-col gap-2">
              {result.problems.map((p, i) =>
                p.kind === "unknownItem" ? (
                  <UnknownItemFix
                    key={i}
                    problem={p}
                    resolved={resolved.get(i) ?? null}
                    note={notes.get(i) ?? null}
                    searching={searchAt === i}
                    query={query}
                    results={searchAt === i ? searchResults : []}
                    recording={item.recording && itemAt === i}
                    seconds={item.seconds}
                    sending={itemSending && itemAt === i}
                    busy={busy}
                    onPick={(productId, name) => resolve(i, productId, name, p.quantity)}
                    onUndo={() => undoResolved(i)}
                    onSearch={() => {
                      setSearchAt(searchAt === i ? null : i)
                      setQuery("")
                    }}
                    onQuery={setQuery}
                    onSpeak={() => startItem(i, p.quantity)}
                    onStopSpeak={item.stop}
                    onCancelSpeak={() => {
                      item.cancel()
                      setItemAt(null)
                    }}
                  />
                ) : (
                  <li key={i} className="rounded-xl border border-amber-700 bg-amber-950 px-3 py-2.5 text-[15px] font-semibold text-amber-100">
                    {problemText(p)}
                  </li>
                )
              )}
              {address?.status === "weak" && (
                <li className="rounded-xl border border-amber-700 bg-amber-950 px-3 py-2.5 text-[15px] font-semibold text-amber-100">
                  Não tenho certeza do endereço. É um destes?
                  <div className="mt-2 flex flex-col gap-1.5">
                    {address.options.map((o) => (
                      <button key={o.placeId} type="button" onClick={() => void pickOption(o)} className="min-h-[44px] rounded-lg border border-amber-500 px-3 text-left text-[15px] font-bold text-amber-50">
                        {o.description}
                      </button>
                    ))}
                  </div>
                </li>
              )}
              {mapNone && (
                <li className="rounded-xl border border-amber-700 bg-amber-950 px-3 py-2.5 text-[15px] font-semibold text-amber-100">
                  Não achei esse endereço em José Bonifácio: confira com o cliente.
                </li>
              )}
            </ul>
          )}
          {/* Abaixo dos avisos: quando a conferência termina, os botões de cima não mudam de lugar. */}
          {address?.status === "checking" && (
            <p className="flex items-center gap-2 text-[15px] text-stone-300">
              <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Conferindo o endereço no mapa…
            </p>
          )}
          {address?.status === "good" && (
            <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-semibold ${address.place.inCity ? "text-sky-300" : "text-orange-300"}`}>
              <MapPin size={16} aria-hidden="true" />
              {address.place.inCity ? `Achado no mapa${address.place.neighborhood ? ` · bairro ${address.place.neighborhood}` : ""}` : "Fora de José Bonifácio? Confirmar"}
              {address.options.length > 1 && (
                <button type="button" onClick={() => setAddress({ status: "weak", options: address.options })} className="min-h-[44px] rounded-lg px-2 font-bold text-sky-200 underline">
                  trocar
                </button>
              )}
            </p>
          )}

          <p className="text-[14px] text-stone-400">Nada foi enviado. Confira e toque em “Mandar pra fila”.</p>
        </section>
      )}
    </div>
  )
}

type UnknownItemProps = {
  problem: Extract<VoiceProblem, { kind: "unknownItem" }>
  resolved: Resolved | null
  note: ItemNote | null
  searching: boolean
  query: string
  results: { id: number; name: string }[]
  recording: boolean
  seconds: number
  sending: boolean
  busy: boolean
  onPick: (productId: number, name: string) => void
  onUndo: () => void
  onSearch: () => void
  onQuery: (q: string) => void
  onSpeak: () => void
  onStopSpeak: () => void
  onCancelSpeak: () => void
}

// "Não temos X": sugestões, busca no cardápio ("Outro sabor") e "Falar o sabor". O sabor escolhido
// entra com a quantidade ouvida e o aviso fica verde, com "Desfazer".
function UnknownItemFix(p: UnknownItemProps) {
  const times = p.problem.quantity > 1 ? `${p.problem.quantity}× ` : ""
  if (p.resolved) {
    return (
      <li className="flex items-center gap-2 rounded-xl border border-emerald-700 bg-emerald-950 px-3 py-2 text-[15px] font-semibold text-emerald-100">
        <Check size={18} className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          Pôs {p.resolved.quantity}× {p.resolved.name}
          <span className="font-normal text-emerald-300"> no lugar de “{p.problem.heard}”</span>
        </span>
        <button type="button" onClick={p.onUndo} className="min-h-[44px] shrink-0 rounded-lg px-2 font-bold text-emerald-200 underline">
          Desfazer
        </button>
      </li>
    )
  }
  const suggestions = p.note && p.note.suggestions.length > 0 ? p.note.suggestions : p.problem.suggestions
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-amber-700 bg-amber-950 px-3 py-2.5 text-[15px] font-semibold text-amber-100">
      {problemText(p.problem)}
      {suggestions.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[14px] font-normal text-amber-200">Você quis dizer:</span>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button
                key={s.productId}
                type="button"
                onClick={() => p.onPick(s.productId, s.name)}
                className="flex min-h-[44px] items-center gap-1 rounded-lg border border-amber-500 px-3 text-[15px] font-bold text-amber-50 active:bg-amber-900"
              >
                {times}
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {p.recording ? (
        <div className="flex flex-col gap-2 rounded-lg border border-red-800 bg-red-950/60 p-2.5" role="status">
          <span className="flex items-center gap-2 font-bold text-stone-100">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
            Gravando 0:{String(p.seconds).padStart(2, "0")} · fale só o sabor
          </span>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button type="button" onClick={p.onStopSpeak} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-orange-500 font-extrabold text-stone-900">
              <Square size={16} aria-hidden="true" /> Parar
            </button>
            <button type="button" onClick={p.onCancelSpeak} className="min-h-[44px] rounded-lg border border-stone-600 px-3 font-bold text-stone-200">
              Cancelar
            </button>
          </div>
        </div>
      ) : p.sending ? (
        <span className="flex min-h-[44px] items-center gap-2 text-stone-200" role="status">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Procurando o sabor…
        </span>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={p.onSearch} aria-expanded={p.searching} disabled={p.busy} className={smallAction}>
            <Search size={16} aria-hidden="true" /> Outro sabor
          </button>
          <button type="button" onClick={p.onSpeak} disabled={p.busy} className={smallAction}>
            <Mic size={16} aria-hidden="true" /> Falar o sabor
          </button>
        </div>
      )}

      {p.note && (
        <p role="alert" className="text-[14px] font-semibold text-amber-200">
          {p.note.message}
        </p>
      )}

      {p.searching && (
        <div className="flex flex-col gap-1.5">
          <input
            type="search"
            autoFocus
            value={p.query}
            onChange={(e) => p.onQuery(e.target.value)}
            placeholder="Buscar no cardápio"
            aria-label="Buscar sabor no cardápio"
            className="min-h-[48px] rounded-lg border border-stone-600 bg-stone-900 px-3 text-[16px] font-normal text-stone-50 placeholder:text-stone-500"
          />
          {p.query.trim() !== "" && p.results.length === 0 && <span className="text-[14px] font-normal text-amber-200">Nada com esse nome.</span>}
          {p.results.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => p.onPick(r.id, r.name)}
              className="min-h-[44px] rounded-lg border border-stone-600 px-3 text-left text-[15px] font-bold text-stone-50 active:bg-stone-800"
            >
              {times}
              {r.name}
            </button>
          ))}
        </div>
      )}
    </li>
  )
}

// Rua conferida com a lista de ruas da cidade: corrigida sozinha (com desfazer), "É uma destas?" ou
// aviso de que não achou. A rua que fica no campo é a que a conferência do mapa usa depois.
function StreetFix({ street, onUse }: { street: StreetState; onUse: (name: string) => void }) {
  const link = "min-h-[44px] shrink-0 rounded-lg px-2 font-bold underline"
  const usingHeard = street.current === street.heard
  if (street.check === "ok") return null
  if (street.check === "none") {
    return (
      <p className="rounded-xl border border-amber-700 bg-amber-950 px-3 py-2.5 text-[15px] font-semibold text-amber-100">
        Não achei “{street.heard}” nas ruas de José Bonifácio: confira com o cliente.
      </p>
    )
  }
  if (!usingHeard) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-700 bg-emerald-950 px-3 py-1.5 text-[15px] font-semibold text-emerald-100">
        <Check size={18} className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          Rua corrigida: {streetCore(street.current)}
          <span className="font-normal text-emerald-300"> · ouvi “{streetCore(street.heard)}”</span>
        </span>
        <button type="button" onClick={() => onUse(street.heard)} className={`${link} text-emerald-200`}>
          desfazer
        </button>
      </div>
    )
  }
  if (street.check === "fixed") {
    return (
      <div className="flex flex-col gap-1.5 rounded-xl border border-stone-700 px-3 py-2 text-[15px] font-semibold text-stone-200">
        <span>Ficou como ouvi: “{streetCore(street.heard)}”</span>
        <button type="button" onClick={() => onUse(street.listed)} className="min-h-[44px] rounded-lg border border-sky-600 px-3 text-left font-bold text-sky-100 active:bg-sky-900">
          Usar {street.listed}
        </button>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-amber-700 bg-amber-950 px-3 py-2.5 text-[15px] font-semibold text-amber-100">
      <span>“{street.heard}” não está nas ruas da cidade. É uma destas?</span>
      <div className="flex flex-col gap-1.5">
        {street.options.map((o) => (
          <button key={o} type="button" onClick={() => onUse(o)} className="min-h-[44px] rounded-lg border border-amber-500 px-3 text-left text-[15px] font-bold text-amber-50 active:bg-amber-900">
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}
