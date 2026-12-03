"use client"

import { useJsApiLoader } from "@react-google-maps/api"
import { useEffect, useState } from "react"

// Constante do módulo: o carregador do Google reclama se a lista mudar entre renderizações.
const LIBRARIES: "places"[] = ["places"]

// O script do Google pode carregar e mesmo assim não funcionar (chave recusada, cobrança
// desativada). Quem perceber isso chama reportMapsFailure, e todo useMapsLoader passa a
// devolver loadError, para os campos voltarem a ser inputs comuns.
let failure: Error | undefined
const listeners = new Set<(e: Error) => void>()

export function reportMapsFailure(error: Error) {
  if (failure) return
  failure = error
  listeners.forEach((listener) => listener(error))
}

if (typeof window !== "undefined") {
  // O Google chama esta função quando recusa a chave (inválida, domínio não liberado...).
  ;(window as Window & { gm_authFailure?: () => void }).gm_authFailure = () =>
    reportMapsFailure(new Error("O Google recusou a chave do Maps"))
}

export function useMapsLoader(): { isLoaded: boolean; loadError: Error | undefined } {
  const { isLoaded, loadError } = useJsApiLoader({
    id: "google-maps",
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "",
    libraries: LIBRARIES,
    // Sugestões em português ("Brasil", "R." etc.), com preferência por resultados do Brasil.
    language: "pt-BR",
    region: "BR",
  })
  const [reported, setReported] = useState<Error | undefined>(failure)

  useEffect(() => {
    if (failure) setReported(failure)
    listeners.add(setReported)
    return () => {
      listeners.delete(setReported)
    }
  }, [])

  return { isLoaded, loadError: loadError ?? reported }
}
