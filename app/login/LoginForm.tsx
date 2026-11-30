"use client"

import { useState } from "react"
import { Lock } from "lucide-react"
import { safeNextPath } from "@/lib/auth/safeNext"

const input =
  "w-full h-14 rounded-xl bg-[#0c0a09] border border-stone-700 px-4 text-lg text-white placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-[#f97316]"
const primary = "w-full h-14 bg-[#f97316] text-stone-950 text-lg font-bold rounded-xl disabled:opacity-60"

type Props = { passwordOpen: boolean; firstDevice: boolean }

async function sendLogin(body: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    if (res.ok) {
      window.location.href = safeNextPath(new URLSearchParams(window.location.search).get("next"), window.location.origin)
      return null
    }
    const data = await res.json().catch(() => null)
    return data?.error ?? "Não foi possível entrar"
  } catch {
    return "Sem conexão. Tente de novo."
  }
}

function CodeForm() {
  const [code, setCode] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")
    const failed = await sendLogin({ code })
    if (failed) {
      setError(failed)
      setCode("")
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <label htmlFor="code" className="mb-2 block text-base font-bold text-stone-200">
          Código de liberação
        </label>
        <input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          placeholder="000000"
          className={`${input} text-center text-3xl font-extrabold tracking-[0.4em] tabular-nums`}
          aria-describedby="code-help"
          required
        />
        <p id="code-help" className="mt-2 text-[15px] text-stone-400">
          Peça um código para quem já usa o painel. Lá é em Mais → Aparelhos → Liberar novo aparelho.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-base text-red-400">
            {error}
          </p>
        )}
      </div>
      <button type="submit" disabled={loading || code.length !== 6} className={primary}>
        {loading ? "Conferindo…" : "Entrar com o código"}
      </button>
    </form>
  )
}

function PasswordForm({ firstDevice }: { firstDevice: boolean }) {
  const [name, setName] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")
    const failed = await sendLogin({ password, deviceName: name })
    if (failed) {
      setError(failed)
      setPassword("")
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-extrabold text-white">{firstDevice ? "Primeiro aparelho" : "Liberar com a senha"}</h2>
        <p className="mt-1 text-[15px] text-stone-400">
          {firstDevice
            ? "Ainda não há nenhum celular liberado. Use a senha do painel para liberar este."
            : "A senha está liberada para recuperar o acesso. Depois, desligue de novo."}
        </p>
      </div>
      <div>
        <label htmlFor="device-name" className="mb-2 block text-base font-bold text-stone-200">
          Nome deste aparelho
        </label>
        <input
          id="device-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          autoComplete="off"
          placeholder="Ex.: Celular do Felipe"
          className={input}
          required
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-2 block text-base font-bold text-stone-200">
          Senha do painel
        </label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          className={input}
          required
        />
        {error && (
          <p role="alert" className="mt-3 text-base text-red-400">
            {error}
          </p>
        )}
      </div>
      <button type="submit" disabled={loading} className={primary}>
        {loading ? "Liberando…" : "Liberar este aparelho"}
      </button>
    </form>
  )
}

export function LoginForm({ passwordOpen, firstDevice }: Props) {
  const passwordFirst = passwordOpen && firstDevice
  const divider = <hr className="border-stone-800" />

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0c0a09] p-4">
      <div className="flex w-full max-w-md flex-col gap-6 rounded-2xl bg-[#1c1917] p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-stone-800 text-orange-400">
            <Lock size={26} aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-white">Aparelho não autorizado</h1>
          <p className="text-base text-stone-400">Só os celulares liberados abrem o painel da Japa Pastel.</p>
        </div>

        {passwordFirst ? (
          <>
            <PasswordForm firstDevice />
            {divider}
            <CodeForm />
          </>
        ) : (
          <>
            <CodeForm />
            {passwordOpen && (
              <>
                {divider}
                <PasswordForm firstDevice={false} />
              </>
            )}
          </>
        )}

        <a href="/" className="flex min-h-[44px] items-center justify-center text-base text-stone-400 hover:text-stone-200">
          ← Voltar para o cardápio
        </a>
      </div>
    </div>
  )
}
