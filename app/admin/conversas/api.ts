"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { QUEUE_POLL_MS } from "@/lib/config"
import { REQUEST_TIMEOUT_MS, errorMessage, goToLogin, timeoutSignal } from "../QueueProvider"

/** Chamada às rotas de Conversas, com os erros em português. */
export async function call<T>(path: string, init: { method: "GET" | "PUT" | "POST"; body?: unknown } = { method: "GET" }): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api/admin/whatsapp${path}`, {
      method: init.method,
      cache: "no-store",
      ...(init.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) }),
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
  return (await res.json()) as T
}

/** Consulta repetida enquanto a tela está à vista, no mesmo passo da Fila. */
export function usePoll<T>(path: string): { data: T | null; error: string | null; refresh: () => Promise<void>; setData: (d: T) => void } {
  const [data, setDataState] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Uma resposta que começou antes de uma mudança feita aqui é velha: descarta.
  const version = useRef(0)

  const setData = useCallback((d: T) => {
    version.current += 1
    setDataState(d)
  }, [])

  const refresh = useCallback(async () => {
    const started = version.current
    try {
      const next = await call<T>(path)
      if (started !== version.current) return
      setDataState(next)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não deu certo. Tente de novo")
    }
  }, [path])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const loop = async () => {
      clearTimeout(timer)
      if (document.hidden) return
      await refresh()
      clearTimeout(timer)
      if (!stopped && !document.hidden) timer = setTimeout(loop, QUEUE_POLL_MS)
    }
    const onVisibility = () => (document.hidden ? clearTimeout(timer) : void loop())
    void loop()
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [refresh])

  return { data, error, refresh, setData }
}
