import { loadCatalog } from "@/lib/catalog"
import { OrderForm } from "../OrderForm"
import { EMPTY_FORM, fromOrderInput } from "../orderFormState"
import { getDraftInput } from "@/lib/whatsapp/panel"
import { getHeldInput } from "@/lib/shortcut/panel"
import { heldNote } from "../../fila/heldView"
import { requireSessionPage } from "@/lib/auth/requireSession"

// O cardápio vem do banco a cada abertura (preço mudou, sabor novo).
export const dynamic = "force-dynamic"

const idParam = (value: string | undefined) => (/^\d{1,9}$/.test(value ?? "") ? Number(value) : null)

// `?conversa=12`: abre com o pedido montado da conversa do WhatsApp; salvar lança e fecha a conversa.
// `?print=12`: o mesmo para um print do atalho que ficou na faixa da Fila.
export default async function NewOrderPage({ searchParams }: { searchParams: { conversa?: string; print?: string } }) {
  const id = idParam(searchParams.conversa)
  const printId = id === null ? idParam(searchParams.print) : null
  const query = id !== null ? `?conversa=${id}` : printId !== null ? `?print=${printId}` : ""
  await requireSessionPage(`/admin/pedido/novo${query}`)
  const [catalog, chat, held] = await Promise.all([
    loadCatalog(),
    id === null ? null : getDraftInput(id).catch(() => null),
    printId === null ? null : getHeldInput(printId).catch(() => null),
  ])
  const input = chat?.input ?? held?.input
  const initial = input
    ? fromOrderInput(input)
    : { ...EMPTY_FORM, customerName: chat?.name ?? "", customerPhone: chat?.phone?.replace(/^55/, "") ?? "" }
  const note = printId === null ? null : held?.input ? heldNote(held.who, held.missing, held.warnings) : "Esse print já saiu da faixa. Confira na Fila."
  return (
    <OrderForm
      catalog={catalog}
      initial={initial}
      editing={null}
      conversation={id !== null && chat ? { id, seen: chat.seen, seq: chat.seq } : null}
      heldId={held?.input ? printId : null}
      note={note}
      lastAddresses={held?.lastAddresses ?? []}
      voiceEnabled={Boolean(process.env.GEMINI_API_KEY)}
    />
  )
}
