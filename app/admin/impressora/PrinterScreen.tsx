"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ChevronRight, CircleCheck, CircleX, Printer, RefreshCw, TriangleAlert, Wifi } from "lucide-react"
// Só o tipo: admin.ts usa o Prisma e não pode ir para o navegador.
import type { PrinterStatus } from "@/lib/printing/admin"
import { canReuseCode, codeMinutesLeft, justPaired, lastSeenText, printerSentence } from "@/lib/printing/view"
import { REQUEST_TIMEOUT_MS, errorMessage, goToLogin, timeoutSignal, useQueue } from "../QueueProvider"
import { UndoToast } from "../UndoToast"

type Action = "code" | "test" | "autoPrint" | "snapAuto" | "remove"
type PairingCode = { code: string; expiresAt: string; issuedAt: string }

// O código fica guardado na aba: recarregar a página no meio da configuração não troca o código
// que a pessoa está digitando na estação.
const CODE_KEY = "impressora:codigo"

function readStoredCode(): PairingCode | null {
  try {
    const c = JSON.parse(sessionStorage.getItem(CODE_KEY) ?? "null") as Partial<PairingCode> | null
    return c && typeof c.code === "string" && typeof c.expiresAt === "string" && typeof c.issuedAt === "string"
      ? { code: c.code, expiresAt: c.expiresAt, issuedAt: c.issuedAt }
      : null
  } catch {
    return null
  }
}

function storeCode(code: PairingCode | null) {
  try {
    if (code) sessionStorage.setItem(CODE_KEY, JSON.stringify(code))
    else sessionStorage.removeItem(CODE_KEY)
  } catch {}
}

async function postPrinter(action: Action, value?: unknown): Promise<unknown> {
  let res: Response
  try {
    res = await fetch("/api/admin/printer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, value }),
      signal: timeoutSignal(REQUEST_TIMEOUT_MS),
    })
  } catch {
    throw new Error("Sem conexão – tente de novo")
  }
  if (res.status === 401) {
    goToLogin()
    throw new Error("Faça login de novo")
  }
  if (!res.ok) throw new Error(await errorMessage(res))
  return res.json()
}

const TONE_BOX = {
  ok: "border-green-700 bg-green-950 text-green-100",
  warn: "border-amber-600 bg-amber-950 text-amber-100",
  error: "border-red-700 bg-red-950 text-red-100",
}
const TONE_ICON = { ok: CircleCheck, warn: TriangleAlert, error: CircleX }

const btnBase = "flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl px-4 font-bold disabled:cursor-not-allowed disabled:opacity-60"
const btnPrimary = `${btnBase} bg-orange-500 text-[19px] font-extrabold text-stone-900`
const btnOutline = `${btnBase} border border-stone-700 text-[17px] text-stone-100`

// Mantém o botão novo na tela até a consulta da fila confirmar (como o "Loja aberta").
function useOptimistic(server: boolean, saving: boolean): [boolean, (value: boolean | null) => void] {
  const [pending, setPending] = useState<boolean | null>(null)
  useEffect(() => {
    if (pending === null || saving) return
    if (pending === server) return setPending(null)
    const timer = setTimeout(() => setPending(null), 8000)
    return () => clearTimeout(timer)
  }, [pending, saving, server])
  return [pending ?? server, setPending]
}

function Toggle({ label, hint, on, onClick, disabled }: { label: string; hint: string; on: boolean; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-stone-700 bg-stone-900 px-4 py-2.5 text-left disabled:opacity-70"
    >
      <span className="flex flex-1 flex-col">
        <span className="text-[18px] font-bold text-stone-50">{label}</span>
        <span className="text-[14px] text-stone-400">{hint}</span>
      </span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-green-500" : "bg-stone-600"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  )
}

export function PrinterScreen({ initial }: { initial: PrinterStatus }) {
  // A fila já consulta a cada 3 s (e para quando o app está escondido) e traz a impressora junto.
  // Até a primeira resposta, vale o que a página trouxe do servidor.
  const { printer, isOpen, refresh } = useQueue()
  const status = printer ?? initial
  const [nowMs, setNowMs] = useState<number | null>(null)
  // Passo a passo na tela: sem estação, ou depois de "Configurar de novo".
  const [setup, setSetup] = useState(!initial.configured)
  const [code, setCode] = useState<PairingCode | null>(null)
  const [codeState, setCodeState] = useState<"idle" | "loading" | "error">("idle")
  const [paired, setPaired] = useState(false)
  const [busy, setBusy] = useState<Action | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ key: number; message: string } | null>(null)

  const autoCodeAsked = useRef(false)
  // Muda quando o passo a passo fecha: um código que chega depois disso não aparece.
  const setupRound = useRef(0)
  // A rodada do pedido de código no ar, para não pedir dois ao mesmo tempo.
  const codeInFlight = useRef<number | null>(null)
  // O código guardado só volta se nenhuma estação foi pareada depois dele.
  const pairedAt = useRef(status.pairedAt)
  pairedAt.current = status.pairedAt

  const connected = status.configured && status.online
  const sentence = printerSentence(status)
  const SentenceIcon = TONE_ICON[sentence.tone]
  const [autoPrint, setAutoPending] = useOptimistic(status.autoPrint, busy === "autoPrint")
  const [snapAuto, setSnapPending] = useOptimistic(status.snapAutoLaunch, busy === "snapAuto")

  const requestCode = useCallback(async () => {
    const round = setupRound.current
    if (codeInFlight.current === round) return
    codeInFlight.current = round
    setCodeState("loading")
    try {
      const next = (await postPrinter("code")) as PairingCode
      // Guarda mesmo se o passo a passo fechou: é o código que vale agora no servidor.
      storeCode(next)
      if (round !== setupRound.current) return
      setCode(next)
      setCodeState("idle")
    } catch {
      if (round === setupRound.current) setCodeState("error")
    } finally {
      if (codeInFlight.current === round) codeInFlight.current = null
    }
  }, [])

  // Relógio para o "Vale por N min" e o dia da última conexão.
  useEffect(() => {
    setNowMs(Date.now())
    const timer = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  // Sem estação (ou depois de desconectar), o passo a passo aparece sozinho.
  useEffect(() => {
    if (status.configured) return
    setSetup(true)
    setPaired(false)
  }, [status.configured])

  // O código aparece sem outro toque: o guardado, se ainda serve; senão, um novo.
  useEffect(() => {
    if (!setup) {
      setupRound.current += 1
      autoCodeAsked.current = false
      setCode(null)
      setCodeState("idle")
      return
    }
    if (autoCodeAsked.current) return
    autoCodeAsked.current = true
    const stored = readStoredCode()
    if (stored && canReuseCode(stored, pairedAt.current, Date.now())) setCode(stored)
    else void requestCode()
  }, [setup, requestCode])

  // Com o código na tela, a estação pareada depois dele que passa a dar sinal acabou de ser configurada.
  useEffect(() => {
    if (!setup || !code || !justPaired(status, code.issuedAt)) return
    storeCode(null)
    setSetup(false)
    setPaired(true)
  }, [setup, code, status])

  const run = async (action: Action, work: () => Promise<void>) => {
    if (busy) return
    setBusy(action)
    setError(null)
    try {
      await work()
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não deu certo. Tente de novo")
    } finally {
      setBusy(null)
    }
  }

  const printTest = () =>
    run("test", async () => {
      // Com a loja fechada, a estação consulta a cada minuto.
      const message = !connected
        ? "Teste na fila. Sai quando a estação conectar."
        : isOpen
          ? "Teste enviado. Deve sair em alguns segundos."
          : "Teste enviado. Deve sair em até 1 minuto."
      await postPrinter("test")
      setNotice({ key: Date.now(), message })
    })

  const toggle = (action: "autoPrint" | "snapAuto", next: boolean, setPending: (v: boolean | null) => void) => {
    if (busy) return
    setPending(next)
    void run(action, async () => {
      try {
        await postPrinter(action, next)
      } catch (e) {
        setPending(null)
        throw e
      }
    })
  }

  const removeStation = () => {
    if (!window.confirm("Desconectar a estação? Ela para de imprimir até ser configurada de novo.")) return
    void run("remove", async () => {
      await postPrinter("remove")
    })
  }

  const setupAgain = () => {
    setPaired(false)
    setSetup(true)
  }

  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-0.5 border-b border-stone-800 px-4 pb-4 pt-4">
        <h1 className="text-[30px] font-extrabold leading-tight tracking-tight">Impressora</h1>
      </header>

      <main className="flex flex-col gap-4 px-4 pb-6 pt-4">
        <section className={`flex flex-col gap-2 rounded-2xl border p-4 ${TONE_BOX[sentence.tone]}`}>
          <p role="status" className="flex items-start gap-2.5 text-[24px] font-extrabold leading-tight">
            <SentenceIcon size={26} strokeWidth={2.4} className="mt-0.5 shrink-0" aria-hidden="true" />
            {sentence.text}
          </p>
          {status.lastSeenAt && (
            <p className="text-[16px] font-semibold opacity-90">Última conexão: {lastSeenText(status.lastSeenAt, nowMs)}</p>
          )}
          {status.waiting > 0 && (
            <p className="text-[16px] font-semibold opacity-90">
              {status.waiting} {status.waiting === 1 ? "cupom esperando" : "cupons esperando"}
            </p>
          )}
        </section>

        {paired && connected && (
          <section role="status" className="flex flex-col gap-2 rounded-2xl border border-green-700 bg-green-950 p-4 text-green-100">
            <p className="flex items-center gap-2.5 text-[24px] font-extrabold leading-tight">
              <CircleCheck size={26} strokeWidth={2.4} className="shrink-0" aria-hidden="true" /> Estação conectada!
            </p>
            <p className="text-[17px] leading-snug">
              Quando a luz ficar verde, toque em <b>Imprimir teste</b>.
            </p>
          </section>
        )}

        {setup && (
          <section className="flex flex-col gap-4 rounded-2xl border border-stone-800 bg-stone-900 p-4">
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-stone-400">Configurar a estação</h2>
            <ol className="flex flex-col gap-4">
              {/* Estação já configurada fica ligada e verde: o BOOT a põe de volta no modo de configuração. */}
              <Step n={1}>
                {status.configured
                  ? "Segure o botão BOOT da estação por 5 segundos, até a luz piscar em azul."
                  : "Ligue a estação na tomada. A luz pisca em azul."}
              </Step>
              <Step n={2}>
                No iPhone, abra <span className="whitespace-nowrap">Ajustes {">"} Wi-Fi</span> e entre na rede{" "}
                <b className="whitespace-nowrap text-stone-50">Japa-Impressora</b>.
              </Step>
              <Step n={3} extra={<CodeBox code={code} state={codeState} nowMs={nowMs} onNew={() => void requestCode()} />}>
                Na página que abrir, escolha o Wi-Fi da loja, digite a senha e este código:
              </Step>
              <Step n={4}>
                Quando a luz ficar verde, toque em <b className="text-stone-50">Imprimir teste</b>.
              </Step>
            </ol>
            {status.configured && (
              <button type="button" onClick={() => setSetup(false)} className={btnOutline}>
                Fechar
              </button>
            )}
          </section>
        )}

        <div className="flex flex-col gap-3">
          <button type="button" onClick={printTest} disabled={busy !== null} className={btnPrimary}>
            <Printer size={22} strokeWidth={2.4} aria-hidden="true" /> {busy === "test" ? "Enviando…" : "Imprimir teste"}
          </button>

          <Toggle
            label="Imprimir sozinho"
            hint={autoPrint ? "Cada pedido novo sai na hora." : "Pedido novo só sai quando você tocar em Imprimir."}
            on={autoPrint}
            onClick={() => toggle("autoPrint", !autoPrint, setAutoPending)}
            disabled={busy !== null}
          />
          <Toggle
            label="Imprimir direto pelo atalho"
            hint={snapAuto ? "Pedido completo entra na fila e imprime." : "O print fica na Fila para você conferir."}
            on={snapAuto}
            onClick={() => toggle("snapAuto", !snapAuto, setSnapPending)}
            disabled={busy !== null}
          />

          {status.configured && !setup && (
            <button type="button" onClick={setupAgain} disabled={busy !== null} className={btnOutline}>
              <Wifi size={20} aria-hidden="true" /> Configurar de novo
            </button>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-red-950 px-3.5 py-2.5 text-[16px] font-bold text-red-200">
            {error}
          </p>
        )}

        {status.configured && (
          <details className="group rounded-2xl border border-stone-800 bg-stone-900">
            <summary className="flex min-h-[56px] cursor-pointer list-none items-center px-4 text-[17px] font-bold text-stone-200 [&::-webkit-details-marker]:hidden">
              Avançado
              <ChevronRight
                size={20}
                className="ml-auto text-stone-500 transition-transform group-open:rotate-90"
                aria-hidden="true"
              />
            </summary>
            <div className="flex flex-col gap-3 border-t border-stone-800 p-4">
              <p className="text-[16px] text-stone-300">
                Versão do programa: <b className="text-stone-50">{status.firmware ?? "—"}</b>
              </p>
              <button
                type="button"
                onClick={removeStation}
                disabled={busy !== null}
                className={`${btnBase} border border-red-900 text-[17px] text-red-300`}
              >
                {busy === "remove" ? "Desconectando…" : "Desconectar estação"}
              </button>
            </div>
          </details>
        )}
      </main>

      {notice && <UndoToast key={notice.key} message={notice.message} onClose={() => setNotice(null)} durationMs={6000} />}
    </div>
  )
}

function Step({ n, children, extra }: { n: number; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-3">
      <div className="flex gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-500 text-[17px] font-extrabold text-stone-900"
        >
          {n}
        </span>
        <p className="pt-1 text-[18px] font-semibold leading-snug text-stone-100">{children}</p>
      </div>
      {extra}
    </li>
  )
}

function CodeBox({
  code,
  state,
  nowMs,
  onNew,
}: {
  code: PairingCode | null
  state: "idle" | "loading" | "error"
  nowMs: number | null
  onNew: () => void
}) {
  const minutes = code ? codeMinutesLeft(code.expiresAt, nowMs ?? Date.now()) : null
  const expired = minutes === 0

  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-stone-700 bg-stone-950 px-3 py-4">
      {code ? (
        <>
          <p
            className={`flex gap-4 font-mono text-[52px] font-extrabold leading-none tracking-[0.12em] tabular-nums ${
              expired ? "text-stone-600 line-through" : "text-orange-400"
            }`}
          >
            <span className="sr-only">Código: {code.code.split("").join(" ")}</span>
            <span aria-hidden="true">{code.code.slice(0, 3)}</span>
            <span aria-hidden="true">{code.code.slice(3)}</span>
          </p>
          <p className={`text-[16px] font-bold ${expired ? "text-red-300" : "text-stone-300"}`}>
            {expired ? "Código vencido. Gere outro." : `Vale por ${minutes} min`}
          </p>
        </>
      ) : (
        <p className="py-3 text-[17px] font-bold text-stone-300">
          {state === "error" ? "Não deu para gerar o código." : "Gerando o código…"}
        </p>
      )}
      {code ? (
        <>
          {state === "error" && <p className="text-[15px] font-bold text-red-300">Não deu para gerar outro. Tente de novo.</p>}
          <button type="button" onClick={onNew} disabled={state === "loading"} className={expired ? btnPrimary : btnOutline}>
            <RefreshCw size={18} aria-hidden="true" /> {state === "loading" ? "Gerando…" : "Gerar outro código"}
          </button>
        </>
      ) : (
        state === "error" && (
          <button type="button" onClick={onNew} className={btnPrimary}>
            <RefreshCw size={18} aria-hidden="true" /> Tentar de novo
          </button>
        )
      )}
    </div>
  )
}
