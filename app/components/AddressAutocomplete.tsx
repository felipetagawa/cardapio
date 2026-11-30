"use client"

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react"
import { reportMapsFailure, useMapsLoader } from "@/lib/maps/useMapsLoader"
import { parsePlace, type ParsedAddress } from "@/lib/maps/parsePlace"

interface AddressAutocompleteProps {
    value: string
    onChange: (address: string) => void
    /** Chamado quando o cliente escolhe uma sugestão do Google. */
    onSelect?: (address: ParsedAddress) => void
    placeholder?: string
    className?: string
    id?: string
    autoComplete?: string
    "aria-invalid"?: boolean
    "aria-describedby"?: string
}

// Área de José Bonifácio, para as sugestões virem da cidade primeiro.
const CITY_BOUNDS = { north: -21.03, south: -21.08, east: -49.68, west: -49.73 }

// O campo é sempre um input comum. Quando o Google carrega, o autocomplete é ligado nele;
// se o Google falha (loadError), o input é trocado por um novo, limpo, sem o aviso de erro do Google.
const AddressAutocomplete = forwardRef<HTMLInputElement, AddressAutocompleteProps>(function AddressAutocomplete(
    { value, onChange, onSelect, placeholder = "Digite o endereço", className = "", ...inputProps },
    ref
) {
    const inputRef = useRef<HTMLInputElement>(null)
    useImperativeHandle(ref, () => inputRef.current as HTMLInputElement)
    const { isLoaded, loadError } = useMapsLoader()
    const refocus = useRef(false)
    const callbacks = useRef({ onChange, onSelect })
    callbacks.current = { onChange, onSelect }

    useEffect(() => {
        const input = inputRef.current
        if (!isLoaded || loadError || !input) return
        const autocomplete = new google.maps.places.Autocomplete(input, {
            componentRestrictions: { country: "br" },
            fields: ["formatted_address", "address_components", "geometry"],
            types: ["address"],
            bounds: CITY_BOUNDS,
            strictBounds: false,
        })
        const listener = autocomplete.addListener("place_changed", () => {
            const parsed = parsePlace(autocomplete.getPlace())
            if (!parsed) return
            callbacks.current.onChange(parsed.formattedAddress)
            callbacks.current.onSelect?.(parsed)
        })
        // Com a cobrança desativada o Google carrega, mas na primeira busca põe embaixo do campo
        // a caixa "This page can't load Google Maps correctly" (com o botão .dismissButton).
        const watcher = new MutationObserver(() => {
            if (!document.querySelector(".pac-container .dismissButton")) return
            watcher.disconnect()
            refocus.current = document.activeElement === input
            reportMapsFailure(new Error("O Google Maps não respondeu"))
        })
        watcher.observe(document.body, { childList: true, subtree: true })
        return () => {
            watcher.disconnect()
            listener.remove()
            google.maps.event.clearInstanceListeners(autocomplete)
            document.querySelectorAll(".pac-container").forEach((el) => el.remove())
        }
    }, [isLoaded, loadError])

    // O input foi trocado no meio da digitação: devolve o foco para o cliente continuar.
    useEffect(() => {
        if (loadError && refocus.current) {
            refocus.current = false
            const input = inputRef.current
            input?.focus()
            input?.setSelectionRange(input.value.length, input.value.length)
        }
    }, [loadError])

    return (
        <input
            key={loadError ? "plain" : "maps"}
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={className}
            {...inputProps}
        />
    )
})

export default AddressAutocomplete
