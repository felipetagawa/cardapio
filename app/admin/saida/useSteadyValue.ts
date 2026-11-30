"use client"

import { useEffect, useRef, useState } from "react"

// Toques recentes na tela, compartilhados por todos os usos do gancho.
let lastTouchAt = 0
let listening = 0
const onPointerDown = () => {
  lastTouchAt = Date.now()
}

/**
 * Devolve `value`, mas só troca o que está na tela quando ninguém tocou nela nos últimos `quietMs`.
 * Assim, uma resposta que chega depois de um toque (consulta da fila, pedido que saiu, mapa que
 * falhou) não muda a lista de lugar debaixo do dedo: a troca espera o dedo parar.
 */
export function useSteadyValue<T>(value: T, quietMs: number): T {
  const [shown, setShown] = useState(value)
  const latest = useRef(value)
  latest.current = value

  useEffect(() => {
    if (listening++ === 0) document.addEventListener("pointerdown", onPointerDown, true)
    return () => {
      if (--listening === 0) document.removeEventListener("pointerdown", onPointerDown, true)
    }
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const apply = () => {
      const wait = lastTouchAt + quietMs - Date.now()
      if (wait > 0) timer = setTimeout(apply, wait)
      else setShown(() => latest.current)
    }
    apply()
    return () => clearTimeout(timer)
  }, [value, quietMs])

  return shown
}
