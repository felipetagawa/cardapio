import { loadCatalog } from "@/lib/catalog"
import { OrderForm } from "../OrderForm"
import { EMPTY_FORM } from "../orderFormState"
import { requireSessionPage } from "@/lib/auth/requireSession"

// O cardápio vem do banco a cada abertura (preço mudou, sabor novo).
export const dynamic = "force-dynamic"

export default async function NewOrderPage() {
  await requireSessionPage("/admin/pedido/novo")
  const catalog = await loadCatalog()
  return <OrderForm catalog={catalog} initial={EMPTY_FORM} editing={null} voiceEnabled={Boolean(process.env.GEMINI_API_KEY)} />
}
