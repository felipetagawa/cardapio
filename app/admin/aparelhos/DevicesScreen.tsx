"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Check, Smartphone } from "lucide-react"
import { TIME_ZONE } from "@/lib/config"
import { formatCode, lastSeenLabel } from "@/lib/auth/deviceRules"

type DeviceRow = { id: string; name: string; createdAt: string; lastSeenAt: string; current: boolean; shortcut: boolean }
type Issued = { code: string; deviceName: string; expiresAt: number; knownIds: Set<string> }

const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TIME_ZONE })
const primary = "flex min-h-[56px] w-full items-center justify-center rounded-xl bg-orange-500 px-4 text-[18px] font-extrabold text-stone-950 disabled:opacity-60"
const secondary = "flex min-h-[48px] items-center justify-center rounded-xl border border-stone-700 px-4 text-[16px] font-bold text-stone-200"
const POLL_MS = 4000

function goToLogin() {
  window.location.href = "/login?next=%2Fadmin%2Faparelhos"
}

function timeLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

export function DevicesScreen() {
  const [devices, setDevices] = useState<DeviceRow[] | null>(null)
  const [loadError, setLoadError] = useState("")

  const load = useCallback(async (): Promise<DeviceRow[] | null> => {
    try {
      const res = await fetch("/api/admin/devices", { cache: "no-store" })
      if (res.status === 401) {
        goToLogin()
        return null
      }
      if (!res.ok) throw new Error()
      const { devices } = (await res.json()) as { devices: DeviceRow[] }
      setDevices(devices)
      setLoadError("")
      return devices
    } catch {
      setLoadError("Não deu para carregar a lista. Confira a internet.")
      return null
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-1 border-b border-stone-800 px-4 pb-4 pt-4">
        <h1 className="text-[30px] font-extrabold leading-tight tracking-tight">Aparelhos</h1>
        <p className="text-[15px] text-stone-400">Só estes celulares abrem o painel.</p>
      </header>

      <main className="flex flex-col gap-4 px-4 pb-8 pt-4">
        <NewDevice devices={devices} reload={load} />

        {loadError && (
          <p role="alert" className="rounded-xl border border-red-900 bg-red-950 px-3.5 py-3 text-[15px] font-bold text-red-200">
            {loadError}
          </p>
        )}

        <section className="flex flex-col gap-2" aria-label="Aparelhos liberados">
          {devices === null && !loadError && <p className="py-6 text-center text-[16px] text-stone-400">Carregando…</p>}
          {devices?.map((d) => (
            <DeviceCard key={d.id} device={d} reload={load} />
          ))}
        </section>
      </main>
    </div>
  )
}

function NewDevice({ devices, reload }: { devices: DeviceRow[] | null; reload: () => Promise<DeviceRow[] | null> }) {
  const [step, setStep] = useState<"idle" | "naming" | "code" | "done">("idle")
  const [name, setName] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [issued, setIssued] = useState<Issued | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (step === "naming") nameRef.current?.focus()
  }, [step])

  // Enquanto o código está na tela: relógio do prazo e conferência se o celular novo já entrou.
  useEffect(() => {
    if (step !== "code" || !issued) return
    const tick = setInterval(() => setNow(Date.now()), 1000)
    const poll = setInterval(async () => {
      const list = await reload()
      if (list?.some((d) => !issued.knownIds.has(d.id))) setStep("done")
    }, POLL_MS)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
    }
  }, [step, issued, reload])

  const generate = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const deviceName = (issued?.deviceName && step !== "naming" ? issued.deviceName : name).trim()
    setBusy(true)
    setError("")
    try {
      const res = await fetch("/api/admin/devices/codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceName }),
      })
      if (res.status === 401) return goToLogin()
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setError(data?.error ?? "Não deu para gerar o código")
        return
      }
      setIssued({
        code: data.code,
        deviceName: data.deviceName,
        expiresAt: new Date(data.expiresAt).getTime(),
        knownIds: new Set((devices ?? []).map((d) => d.id)),
      })
      setNow(Date.now())
      setStep("code")
    } catch {
      setError("Sem conexão. Tente de novo.")
    } finally {
      setBusy(false)
    }
  }

  const close = () => {
    setStep("idle")
    setName("")
    setIssued(null)
    setError("")
  }

  if (step === "idle") {
    return (
      <button type="button" onClick={() => setStep("naming")} className={primary}>
        Liberar novo aparelho
      </button>
    )
  }

  if (step === "naming") {
    return (
      <form onSubmit={generate} className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900 p-4">
        <label htmlFor="new-device-name" className="text-[17px] font-extrabold text-stone-50">
          De quem é o celular novo?
        </label>
        <input
          id="new-device-name"
          ref={nameRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          autoComplete="off"
          placeholder="Ex.: Celular da Maria"
          className="h-14 w-full rounded-xl border border-stone-700 bg-stone-950 px-4 text-[18px] text-white placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          required
        />
        {error && (
          <p role="alert" className="text-[15px] text-red-400">
            {error}
          </p>
        )}
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <button type="submit" disabled={busy || !name.trim()} className={primary}>
            {busy ? "Gerando…" : "Gerar código"}
          </button>
          <button type="button" onClick={close} className={secondary}>
            Cancelar
          </button>
        </div>
      </form>
    )
  }

  if (step === "done" && issued) {
    return (
      <div role="status" className="flex flex-col gap-3 rounded-2xl border border-green-800 bg-green-950 p-4">
        <p className="flex items-center gap-2 text-[18px] font-extrabold text-green-100">
          <Check size={22} aria-hidden="true" /> {issued.deviceName} já entrou no painel.
        </p>
        <button type="button" onClick={close} className={secondary}>
          Fechar
        </button>
      </div>
    )
  }

  if (!issued) return null
  const left = issued.expiresAt - now
  const expired = left <= 0

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-orange-800 bg-stone-900 p-4">
      <p className="text-[15px] font-bold text-stone-300">Código para {issued.deviceName}</p>
      {expired ? (
        <p role="status" className="text-[18px] font-extrabold text-red-300">
          Este código venceu. Gere outro.
        </p>
      ) : (
        <>
          <p className="text-center text-[52px] font-extrabold leading-none tracking-[0.08em] tabular-nums text-orange-400" aria-label={`Código ${issued.code.split("").join(" ")}`}>
            {formatCode(issued.code)}
          </p>
          <p className="text-center text-[16px] font-bold text-stone-200">
            Vale por mais <span className="tabular-nums">{timeLeft(left)}</span>
          </p>
          <p className="text-[15px] text-stone-400">
            No celular novo, abra o painel e digite este código. Ele serve uma vez só.
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="text-[15px] text-red-400">
          {error}
        </p>
      )}
      {expired ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => generate()} disabled={busy} className={`${primary} min-h-[48px] text-[16px]`}>
            {busy ? "Gerando…" : "Gerar outro"}
          </button>
          <button type="button" onClick={close} className={secondary}>
            Fechar
          </button>
        </div>
      ) : (
        <button type="button" onClick={close} className={secondary}>
          Pronto
        </button>
      )}
    </div>
  )
}

function DeviceCard({ device, reload }: { device: DeviceRow; reload: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const remove = async () => {
    setBusy(true)
    setError("")
    try {
      const res = await fetch(`/api/admin/devices/${encodeURIComponent(device.id)}`, { method: "DELETE" })
      if (res.status === 401) return goToLogin()
      const data = await res.json().catch(() => null)
      if (!res.ok && res.status !== 404) {
        setError(data?.error ?? "Não deu para remover")
        return
      }
      if (data?.removedSelf) return goToLogin()
      reload()
    } catch {
      setError("Sem conexão. Tente de novo.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900 p-3.5">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-800 text-stone-300">
          <Smartphone size={20} aria-hidden="true" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-[18px] font-extrabold text-stone-50">{device.name}</span>
            {device.current && (
              <span className="rounded-md bg-orange-500 px-2 py-0.5 text-[12px] font-extrabold uppercase tracking-wide text-stone-950">
                este aparelho
              </span>
            )}
          </div>
          <span className="text-[14px] text-stone-400">Liberado em {dateFmt.format(new Date(device.createdAt))}</span>
          <span className="text-[14px] text-stone-400">
            Último uso: {device.current ? "agora" : lastSeenLabel(new Date(device.lastSeenAt), new Date(), TIME_ZONE)}
          </span>
        </div>
        {!confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="flex min-h-[44px] shrink-0 items-center rounded-xl border border-stone-700 px-3.5 text-[15px] font-bold text-red-300"
          >
            Remover
          </button>
        )}
      </div>

      {confirming && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-red-900 bg-red-950/60 p-3">
          <p className="text-[15px] font-bold text-red-100">
            {device.current
              ? "Remover este aparelho? Você sai do painel agora e só volta com um código novo."
              : `Remover ${device.name}? Ele sai do painel na hora.`}
          </p>
          {error && (
            <p role="alert" className="text-[14px] text-red-300">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              className="flex min-h-[48px] items-center justify-center rounded-xl bg-red-600 px-3 text-[16px] font-extrabold text-white disabled:opacity-60"
            >
              {busy ? "Removendo…" : "Sim, remover"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={secondary}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {!confirming && <Shortcut device={device} reload={reload} />}
    </div>
  )
}

/** Chave do atalho do iPhone: criada no próprio aparelho, mostrada uma vez, desligada de qualquer um. */
function Shortcut({ device, reload }: { device: DeviceRow; reload: () => void }) {
  const [key, setKey] = useState("")
  const [copied, setCopied] = useState(false)
  const [turningOff, setTurningOff] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  if (!device.current && !device.shortcut) return null

  const call = async (method: "POST" | "DELETE") => {
    setBusy(true)
    setError("")
    try {
      const url = method === "POST" ? "/api/admin/shortcut-key" : `/api/admin/shortcut-key?deviceId=${encodeURIComponent(device.id)}`
      const res = await fetch(url, { method })
      if (res.status === 401) return goToLogin()
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setError(data?.error ?? "Não deu certo. Tente de novo.")
        return
      }
      setKey(method === "POST" ? data.key : "")
      setCopied(false)
      setTurningOff(false)
      reload()
    } catch {
      setError("Sem conexão. Tente de novo.")
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(key)
      setCopied(true)
    } catch {
      setError("Não deu para copiar. Segure o dedo na chave e copie.")
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-stone-800 pt-3">
      {device.shortcut && <p className="text-[14px] font-bold text-green-300">Atalho do iPhone ligado</p>}

      {key && (
        <div className="flex flex-col gap-2 rounded-xl border border-orange-700 bg-stone-950 p-3">
          <p className="text-[15px] font-extrabold text-stone-50">Chave do atalho</p>
          <p className="select-all break-all font-mono text-[15px] text-orange-300">{key}</p>
          <p className="text-[14px] text-stone-400">Ela só aparece agora. Se perder, crie outra.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={copy} className={`${primary} min-h-[48px] text-[16px]`}>
              {copied ? "Copiado" : "Copiar"}
            </button>
            <button type="button" onClick={() => setKey("")} className={secondary}>
              Pronto
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-[14px] text-red-400">
          {error}
        </p>
      )}

      {turningOff ? (
        <div className="flex flex-col gap-2.5 rounded-xl border border-red-900 bg-red-950/60 p-3">
          <p className="text-[15px] font-bold text-red-100">Desligar o atalho de {device.name}? Os prints dele param de entrar na hora.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => call("DELETE")} disabled={busy} className="flex min-h-[48px] items-center justify-center rounded-xl bg-red-600 px-3 text-[16px] font-extrabold text-white disabled:opacity-60">
              {busy ? "Desligando…" : "Sim, desligar"}
            </button>
            <button type="button" onClick={() => setTurningOff(false)} disabled={busy} className={secondary}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        !key && (
          <>
            {device.current && (
              <button type="button" onClick={() => call("POST")} disabled={busy} className={secondary}>
                {busy ? "Criando…" : device.shortcut ? "Criar outra chave" : "Criar atalho do iPhone"}
              </button>
            )}
            {device.shortcut && (
              <button type="button" onClick={() => setTurningOff(true)} className="flex min-h-[44px] items-center justify-center rounded-xl px-3 text-[15px] font-bold text-red-300">
                Desligar atalho
              </button>
            )}
          </>
        )
      )}
    </div>
  )
}
