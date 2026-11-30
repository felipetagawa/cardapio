"use client"

import { useEffect, useRef } from "react"
import { GoogleMap, OVERLAY_LAYER, OVERLAY_MOUSE_TARGET, OverlayViewF } from "@react-google-maps/api"
import { MapPinOff, Store } from "lucide-react"
import { LATE_AFTER_MIN, SHOP_LOCATION } from "@/lib/config"
import { reportMapsFailure, useMapsLoader } from "@/lib/maps/useMapsLoader"
import type { DispatchRow } from "./dispatch"
import { useSteadyValue } from "./useSteadyValue"

type Props = {
  rows: DispatchRow[]
  selected: Set<number>
  onToggle: (row: DispatchRow) => void
}

const HAS_KEY = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY)
const MAP_HEIGHT = "h-[240px]"
const MARKER_SIZE = 48
const MAP_STYLE = { width: "100%", height: "100%" }
const MAP_OPTIONS = {
  disableDefaultUI: true,
  clickableIcons: false,
  keyboardShortcuts: false,
  // Um dedo rola a página; o mapa mexe com dois. Para marcar, basta tocar no número.
  gestureHandling: "cooperative",
  styles: [
    { featureType: "poi", stylers: [{ visibility: "off" }] },
    { featureType: "transit", stylers: [{ visibility: "off" }] },
  ],
}
const centerOn = (w: number, h: number) => ({ x: -w / 2, y: -h / 2 })

export function SaidaMap(props: Props) {
  // Sem chave, já se sabe na primeira tela: a faixa curta aparece de cara, sem mexer em nada depois.
  if (!HAS_KEY) return <MapUnavailable />
  return <LiveMap {...props} />
}

function MapUnavailable() {
  return (
    <div className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-stone-800 bg-stone-900 px-4 py-2 text-stone-300">
      <MapPinOff size={22} className="shrink-0 text-stone-400" aria-hidden="true" />
      <p className="text-[15px] leading-snug">
        <b className="text-stone-100">Mapa indisponível.</b> A lista abaixo funciona sem ele.
      </p>
    </div>
  )
}

function LiveMap({ rows, selected, onToggle }: Props) {
  const { isLoaded, loadError } = useMapsLoader()
  // A falha pode ser descoberta depois que a tela já apareceu; o mapa só encolhe com o dedo parado.
  const failed = useSteadyValue(Boolean(loadError), 1200)
  const box = useRef<HTMLDivElement>(null)

  // Com a chave recusada (cobrança desativada, domínio não liberado) o Google carrega e põe no
  // mapa um aviso de erro em vez das ruas. Quem vê isso avisa o carregador, como no endereço.
  useEffect(() => {
    const el = box.current
    if (!isLoaded || loadError || !el) return
    const check = () => {
      if (!el.querySelector(".gm-err-container, .dismissButton")) return false
      reportMapsFailure(new Error("O Google Maps não mostrou o mapa"))
      return true
    }
    if (check()) return
    const watcher = new MutationObserver(() => {
      if (check()) watcher.disconnect()
    })
    watcher.observe(el, { childList: true, subtree: true })
    return () => watcher.disconnect()
  }, [isLoaded, loadError])

  if (failed) return <MapUnavailable />

  const pinned = rows.filter((r) => r.order.lat !== null && r.order.lng !== null)

  return (
    <div className="flex flex-col gap-2.5">
      <div ref={box} className={`relative ${MAP_HEIGHT} overflow-hidden rounded-2xl border border-stone-800 bg-stone-900`}>
        {isLoaded && !loadError ? (
          <GoogleMap mapContainerStyle={MAP_STYLE} center={SHOP_LOCATION} zoom={14} options={MAP_OPTIONS}>
            <OverlayViewF position={SHOP_LOCATION} mapPaneName={OVERLAY_LAYER} getPixelPositionOffset={centerOn}>
              <div className="pointer-events-none relative flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-stone-100 text-stone-900 shadow">
                <Store size={18} strokeWidth={2.4} aria-hidden="true" />
                <span className="absolute left-1/2 top-[33px] -translate-x-1/2 whitespace-nowrap rounded bg-stone-950/85 px-1.5 text-[11px] font-bold text-stone-100">
                  Pastelaria
                </span>
              </div>
            </OverlayViewF>
            {pinned.map((row) => (
              <OverlayViewF
                key={row.order.id}
                position={{ lat: row.order.lat as number, lng: row.order.lng as number }}
                mapPaneName={OVERLAY_MOUSE_TARGET}
                getPixelPositionOffset={centerOn}
                zIndex={selected.has(row.order.id) ? 3 : row.selectable ? 2 : 1}
              >
                <Marker row={row} selected={selected.has(row.order.id)} onToggle={onToggle} />
              </OverlayViewF>
            ))}
          </GoogleMap>
        ) : (
          <p className="flex h-full items-center justify-center text-[15px] text-stone-400">
            {loadError ? "Mapa indisponível" : "Carregando o mapa…"}
          </p>
        )}
      </div>
      <Legend />
    </div>
  )
}

function Marker({ row, selected, onToggle }: { row: DispatchRow; selected: boolean; onToggle: (row: DispatchRow) => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // Sem isto, o toque no número também chega ao mapa e vira arrasto ou clique no mapa.
    if (ref.current) google.maps.OverlayView.preventMapHitsAndGesturesFrom(ref.current)
  }, [])

  const { order, selectable, late, minutes } = row
  const circle = selected
    ? "bg-orange-500 text-stone-900"
    : selectable
      ? "border-2 border-sky-300 bg-sky-900 text-sky-50"
      : "border-2 border-dashed border-stone-400 bg-stone-950 text-stone-300"
  const label = !selectable ? "cozinha" : `${minutes} min`
  const state = selected ? "marcado" : selectable ? "pronto" : "na cozinha"

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => onToggle(row)}
      aria-pressed={selectable ? selected : undefined}
      aria-label={`Pedido ${order.number}, ${state}, ${minutes} min${late ? ", atrasado" : ""}`}
      className="relative flex items-center justify-center"
      style={{ width: MARKER_SIZE, height: MARKER_SIZE }}
    >
      <span
        className={`flex h-[34px] w-[34px] items-center justify-center rounded-full text-[15px] font-extrabold shadow-md ${circle}`}
        style={late ? { outline: "3px solid #ef4444", outlineOffset: 2 } : undefined}
      >
        {order.number}
      </span>
      <span
        className={`pointer-events-none absolute left-1/2 top-[44px] -translate-x-1/2 whitespace-nowrap rounded bg-stone-950/85 px-1.5 text-[11px] font-bold ${
          late ? "text-red-300" : "text-stone-200"
        }`}
      >
        {label}
      </span>
    </button>
  )
}

function Legend() {
  const dot = "h-3 w-3 shrink-0 rounded-full"
  return (
    <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] text-stone-300">
      <span className="flex items-center gap-1.5">
        <span className={`${dot} bg-orange-500`} /> Vai levar
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${dot} border-2 border-sky-300 bg-sky-900`} /> Pronto
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${dot} border-2 border-dashed border-stone-400`} /> Na cozinha
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${dot} border-2 border-red-500`} /> Esperando {LATE_AFTER_MIN} min ou mais
      </span>
    </div>
  )
}
