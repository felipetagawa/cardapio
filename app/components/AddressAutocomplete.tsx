"use client"

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react"
import { X } from "lucide-react"
import { reportMapsFailure, useMapsLoader } from "@/lib/maps/useMapsLoader"
import { parsePlace, type ParsedAddress } from "@/lib/maps/parsePlace"

interface AddressAutocompleteProps {
    value: string
    onChange: (address: string) => void
    /** Chamado quando o cliente escolhe uma sugestão do Google. */
    onSelect?: (address: ParsedAddress) => void
    /** Tocou no × do campo: o texto já foi apagado (onChange("")); quem usa desfaz o que a sugestão preencheu. */
    onClear?: () => void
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
    { value, onChange, onSelect, onClear, placeholder = "Digite o endereço", className = "", ...inputProps },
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

    // × dentro do campo: apaga tudo de uma vez (no celular, apagar letra por letra um endereço
    // longo escolhido sem querer era o único jeito). O foco fica no campo para digitar de novo.
    const clear = () => {
        onChange("")
        onClear?.()
        document.querySelectorAll<HTMLElement>(".pac-container").forEach((el) => (el.style.display = "none"))
        inputRef.current?.focus()
    }

    return (
        <div className="relative w-full">
            <input
                key={loadError ? "plain" : "maps"}
                ref={inputRef}
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                className={className}
                style={value ? { paddingRight: "3rem" } : undefined}
                {...inputProps}
            />
            {value && (
                <button
                    type="button"
                    aria-label="Limpar endereço"
                    // Sem isto o toque tira o foco do campo antes de apagar.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={clear}
                    className="absolute inset-y-0 right-0 flex w-12 min-h-[44px] items-center justify-center text-current opacity-60 [touch-action:manipulation] active:opacity-100"
                >
                    <X size={20} aria-hidden="true" />
                </button>
            )}
        </div>
    )
})

export default AddressAutocomplete
