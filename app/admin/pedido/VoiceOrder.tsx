"use client"

import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Check, Loader2, MapPin, Mic, MicOff, Square, X } from "lucide-react"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import { findVoiceAddress, placeFromOption, voicePlaceText, type AddressOption, type VoiceAddressMatch } from "@/lib/maps/voiceAddress"
import type { ParsedAddress } from "@/lib/maps/parsePlace"
import { useMapsLoader } from "@/lib/maps/useMapsLoader"
import type { VoiceProblem, VoiceResult } from "@/lib/voice/validate"

const MAX_SECONDS = 60
const MIME_CHOICES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]

type Props = {
  enabled: boolean
  /** Põe itens e campos vazios no formulário. Devolve se o endereço ouvido entrou no campo. */
  onApply: (result: VoiceResult) => { addressApplied: boolean }
  onAddItem: (productId: number, quantity: number) => void
  onUsePlace: (place: ParsedAddress, text: string) => void
}

type Phase = "idle" | "recording" | "sending" | "done" | "error"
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
    case "badPhone":
      return "Telefone incompleto: confira."
  }
}

// "Falar pedido": grava, manda para /api/admin/voice-order e mostra o que entendeu. Nunca manda o
// pedido para a fila: quem confere e toca em "Mandar pra fila" é o atendente.
export function VoiceOrder({ enabled, onApply, onAddItem, onUsePlace }: Props) {
  const [phase, setPhase] = useState<Phase>("idle")
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<VoiceResult | null>(null)
  const [address, setAddress] = useState<AddressState>(null)
  const [added, setAdded] = useState<Set<string>>(new Set())
  const recorder = useRef<MediaRecorder | null>(null)
  const cancelled = useRef(false)
  const tick = useRef<ReturnType<typeof setInterval> | null>(null)
  const { isLoaded: mapsLoaded } = useMapsLoader()

  useEffect(() => () => stopEverything(), [])

  function stopEverything() {
    if (tick.current) clearInterval(tick.current)
    tick.current = null
    const rec = recorder.current
    if (rec && rec.state !== "inactive") {
      cancelled.current = true
      rec.stop()
    }
  }

  async function start() {
    setError(null)
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Este navegador não grava áudio. Preencha à mão.")
      setPhase("error")
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ""
      setError(name === "NotAllowedError" || name === "SecurityError" ? PERMISSION_HELP : "Não deu para abrir o microfone.")
      setPhase("error")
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
      if (cancelled.current) return
      void send(new Blob(chunks, { type: (rec.mimeType || mimeType || "audio/mp4").split(";")[0] }))
    }
    recorder.current = rec
    rec.start()
    setSeconds(0)
    setPhase("recording")
    const startedAt = Date.now()
    tick.current = setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000)
      setSeconds(s)
      if (s >= MAX_SECONDS && rec.state === "recording") rec.stop()
    }, 250)
  }

  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop()
  }

  function cancel() {
    cancelled.current = true
    stop()
    setPhase("idle")
  }

  async function send(blob: Blob) {
    if (blob.size < 1200) {
      setError("Não ouvi nada. Grave de novo, mais perto do celular.")
      setPhase("error")
      return
    }
    if (!navigator.onLine) {
      setError("Sem internet. Preencha à mão ou tente quando voltar.")
      setPhase("error")
      return
    }
    setPhase("sending")
    const form = new FormData()
    const ext = blob.type.includes("webm") ? "webm" : blob.type.includes("ogg") ? "ogg" : "m4a"
    form.append("audio", blob, `pedido.${ext}`)
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), 30_000)
    try {
      const res = await fetch("/api/admin/voice-order", { method: "POST", body: form, signal: abort.signal })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "A voz não funcionou agora. Preencha à mão.")
      const r = data.result as VoiceResult
      setResult(r)
      setAdded(new Set())
      setPhase("done")
      const { addressApplied } = onApply(r)
      if (addressApplied && r.address) void checkAddress(r.address.street, r.address.number)
      else setAddress(null)
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === "AbortError"
      setError(aborted ? "Demorou demais. Tente de novo ou preencha à mão." : e instanceof Error ? e.message : "A voz não funcionou agora.")
      setPhase("error")
    } finally {
      clearTimeout(timer)
    }
  }

  async function checkAddress(street: string, number: string) {
    if (!mapsLoaded) {
      setAddress({ status: "unavailable" })
      return
    }
    setAddress({ status: "checking" })
    const match = await findVoiceAddress(street, number)
    setAddress(match)
    if (match.status === "good") onUsePlace(match.place, voicePlaceText(match.place, number))
  }

  async function pickOption(option: AddressOption) {
    const place = await placeFromOption(option.placeId)
    if (!place) return
    const number = result?.address?.number ?? ""
    onUsePlace(place, voicePlaceText(place, number))
    setAddress({ status: "good", place, option, options: [option] })
  }

  if (!enabled) {
    return (
      <div className="flex min-h-[56px] items-center gap-2.5 rounded-2xl border border-stone-800 px-4 text-[16px] font-semibold text-stone-500">
        <MicOff size={20} aria-hidden="true" /> Voz desligada
      </div>
    )
  }

  if (phase === "recording") {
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
          <button type="button" onClick={stop} className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-orange-500 text-[18px] font-extrabold text-stone-900">
            <Square size={18} aria-hidden="true" /> Parar
          </button>
          <button type="button" onClick={cancel} className="min-h-[52px] rounded-xl border border-stone-600 px-4 text-[16px] font-bold text-stone-200">
            Cancelar
          </button>
        </div>
      </div>
    )
  }

  if (phase === "sending") {
    return (
      <div className="flex min-h-[56px] items-center gap-2.5 rounded-2xl border border-stone-700 px-4 text-[17px] font-bold text-stone-200" role="status">
        <Loader2 size={20} className="animate-spin" aria-hidden="true" /> Entendendo…
      </div>
    )
  }

  const button = (
    <button
      type="button"
      onClick={start}
      className="flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-orange-500/70 text-[18px] font-extrabold text-orange-300 active:bg-orange-950"
    >
      <Mic size={22} aria-hidden="true" /> {phase === "done" ? "Falar mais" : "Falar pedido"}
    </button>
  )

  return (
    <div className="flex flex-col gap-2.5">
      {button}
      {phase === "error" && error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-700 bg-amber-950 px-3.5 py-3 text-[16px] font-semibold text-amber-100">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
      {phase === "done" && result && (
        <section aria-label="O que a voz entendeu" className="flex flex-col gap-2.5 rounded-2xl border border-sky-800 bg-sky-950/40 p-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[17px] font-extrabold text-sky-100">Entendi</h3>
            <button type="button" onClick={() => setPhase("idle")} aria-label="Fechar o resumo da voz" className="flex h-11 w-11 items-center justify-center rounded-lg text-stone-300">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {result.items.length > 0 && (
            <ul className="flex flex-col gap-0.5 text-[16px] font-semibold text-stone-50">
              {result.items.map((item, i) => (
                <li key={i}>
                  {item.quantity}× {item.name}
                  {item.removals.length > 0 && <span className="text-red-300"> · {item.removals.map((r) => `sem ${r.toLocaleLowerCase("pt-BR")}`).join(", ")}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="text-[15px] text-stone-300">
            {result.pickup ? "Retirada no balcão" : result.address ? `Entrega: ${result.address.street}${result.address.number ? `, ${result.address.number}` : ""}` : "Entrega"}
            {result.paymentMethod && ` · ${paymentLabel(result.paymentMethod)}${result.paid ? " (pago)" : ""}${result.changeFor ? ` · troco p/ ${formatBRL(result.changeFor)}` : ""}`}
            {result.customerName && ` · ${result.customerName}`}
          </p>
          {result.transcript && <p className="text-[14px] italic leading-snug text-stone-400">“{result.transcript}”</p>}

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

          {(result.problems.length > 0 || address?.status === "weak" || address?.status === "none") && (
            <ul className="flex flex-col gap-2">
              {result.problems.map((p, i) => (
                <li key={i} className="rounded-xl border border-amber-700 bg-amber-950 px-3 py-2.5 text-[15px] font-semibold text-amber-100">
                  {problemText(p)}
                  {p.kind === "unknownItem" && p.suggestions.length > 0 && (
                    <div className="mt-2 flex flex-col gap-1.5">
                      <span className="text-[14px] font-normal text-amber-200">Você quis dizer:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {p.suggestions.map((s) => {
                          const key = `${i}-${s.productId}`
                          const done = added.has(key)
                          return (
                            <button
                              key={s.productId}
                              type="button"
                              disabled={done}
                              onClick={() => {
                                onAddItem(s.productId, p.quantity)
                                setAdded(new Set(added).add(key))
                              }}
                              className="flex min-h-[44px] items-center gap-1 rounded-lg border border-amber-500 px-3 text-[15px] font-bold text-amber-50 disabled:border-emerald-600 disabled:text-emerald-200"
                            >
                              {done && <Check size={16} aria-hidden="true" />}
                              {p.quantity > 1 ? `${p.quantity}× ` : ""}
                              {s.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </li>
              ))}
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
              {address?.status === "none" && (
                <li className="rounded-xl border border-amber-700 bg-amber-950 px-3 py-2.5 text-[15px] font-semibold text-amber-100">
                  Não achei esse endereço em José Bonifácio: confira com o cliente.
                </li>
              )}
            </ul>
          )}
          <p className="text-[14px] text-stone-400">Nada foi enviado. Confira e toque em “Mandar pra fila”.</p>
        </section>
      )}
    </div>
  )
}
