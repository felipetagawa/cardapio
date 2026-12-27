import { Check } from "lucide-react"
import { lastAddressTitle } from "../fila/heldView"
import type { KnownCustomer } from "./orderFormState"

export type LastAddressOption = KnownCustomer & { at: string }

/**
 * Endereços dos últimos pedidos com o nome do contato. Duas pessoas podem ter o mesmo nome: nada entra
 * sozinho, e com mais de um a tela avisa. O escolhido fica marcado, e dá para trocar.
 */
export function LastAddresses({ options, current, onUse }: { options: LastAddressOption[]; current: string; onUse: (c: KnownCustomer) => void }) {
  if (options.length === 0) return null
  return (
    <section aria-label="Endereços de pedidos anteriores" className="-mt-3 flex flex-col gap-2">
      {options.length > 1 && (
        <p className="px-1 text-[16px] font-bold text-sky-200">
          {options.length} endereços com o nome {options[0].name ?? "desse cliente"}. Qual é?
        </p>
      )}
      {options.map((o) => {
        const chosen = o.address === current
        return (
          <div key={o.at} className="flex min-h-[64px] items-center gap-2.5 rounded-xl border border-sky-700 bg-sky-950 px-3 py-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="break-words text-[16px] font-bold leading-snug text-sky-100">
                {o.address}
                {o.neighborhood ? ` · ${o.neighborhood}` : ""}
              </span>
              <span className="text-[14px] text-sky-200">{lastAddressTitle(o)}</span>
            </div>
            {chosen ? (
              <span className="ml-auto flex min-h-[48px] shrink-0 items-center gap-1 px-2 text-[16px] font-extrabold text-sky-300">
                <Check size={18} aria-hidden="true" /> No pedido
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onUse(o)}
                aria-label={`Usar ${o.address}`}
                className="ml-auto min-h-[48px] shrink-0 rounded-xl bg-sky-400 px-4 text-[16px] font-extrabold text-sky-950"
              >
                Usar
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
}
