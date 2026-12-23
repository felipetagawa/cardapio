import { loadCatalog } from "@/lib/catalog"
import { OrderForm } from "../OrderForm"
import { EMPTY_FORM, fromOrderInput } from "../orderFormState"
import { getDraftInput } from "@/lib/whatsapp/panel"
import { requireSessionPage } from "@/lib/auth/requireSession"

// O cardápio vem do banco a cada abertura (preço mudou, sabor novo).
export const dynamic = "force-dynamic"

// `?conversa=12`: abre com o pedido montado da conversa do WhatsApp; salvar lança e fecha a conversa.
export default async function NewOrderPage({ searchParams }: { searchParams: { conversa?: string } }) {
  const id = /^\d{1,9}$/.test(searchParams.conversa ?? "") ? Number(searchParams.conversa) : null
  await requireSessionPage(id === null ? "/admin/pedido/novo" : `/admin/pedido/novo?conversa=${id}`)
  const [catalog, chat] = await Promise.all([loadCatalog(), id === null ? null : getDraftInput(id).catch(() => null)])
  const initial = chat?.input
    ? fromOrderInput(chat.input)
    : { ...EMPTY_FORM, customerName: chat?.name ?? "", customerPhone: chat?.phone?.replace(/^55/, "") ?? "" }
  return (
    <OrderForm
      catalog={catalog}
      initial={initial}
      editing={null}
      conversation={id !== null && chat ? { id, seen: chat.seen, seq: chat.seq } : null}
      voiceEnabled={Boolean(process.env.GEMINI_API_KEY)}
    />
  )
}
