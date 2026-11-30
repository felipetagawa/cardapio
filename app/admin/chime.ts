// O iPhone só deixa tocar som depois de um toque na tela: o primeiro toque
// cria (ou acorda) o AudioContext, e daí em diante o aviso toca sozinho.

type WindowWithWebkit = Window & { webkitAudioContext?: typeof AudioContext }

let ctx: AudioContext | null = null

export function unlockAudio(): void {
  if (typeof window === "undefined") return
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext
    if (!Ctor) return
    ctx = new Ctor()
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {})
  // Um som mudo dentro do toque termina de liberar o áudio no Safari.
  const silent = ctx.createOscillator()
  const gain = ctx.createGain()
  gain.gain.value = 0
  silent.connect(gain).connect(ctx.destination)
  silent.start()
  silent.stop(ctx.currentTime + 0.01)
}

export function isAudioReady(): boolean {
  return ctx?.state === "running"
}

function beep(at: number, frequency: number) {
  if (!ctx) return
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = "sine"
  osc.frequency.value = frequency
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(0.6, at + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.25)
  osc.connect(gain).connect(ctx.destination)
  osc.start(at)
  osc.stop(at + 0.3)
}

export function playChime(): void {
  if (!ctx || ctx.state !== "running") return
  const t = ctx.currentTime + 0.02
  beep(t, 880)
  beep(t + 0.32, 1320)
}
