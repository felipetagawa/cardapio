import Link from "next/link"
import { notFound } from "next/navigation"
import { loadCatalog } from "@/lib/catalog"
import { ACTIVE_STAGES } from "@/lib/domain/stage"
import { getOrder } from "@/lib/orders/service"
import { NotFoundError } from "@/lib/orders/types"
import { OrderForm } from "../OrderForm"
import { fromQueueOrder } from "../orderFormState"
import { requireSessionPage } from "@/lib/auth/requireSession"
import { DeleteOrderButton } from "../../components/DeleteOrderButton"

export const dynamic = "force-dynamic"

async function findOrder(rawId: string) {
  const id = Number(rawId)
  if (!Number.isInteger(id) || id < 1) return null
  try {
    return await getOrder(id)
  } catch (e) {
    if (e instanceof NotFoundError) return null
    throw e
  }
}

export default async function EditOrderPage({ params }: { params: { id: string } }) {
  await requireSessionPage(`/admin/pedido/${params.id}`)
  const [order, catalog] = await Promise.all([findOrder(params.id), loadCatalog()])
  if (!order) notFound()

  if (!ACTIVE_STAGES.includes(order.stage)) {
    return (
      <div className="flex flex-col items-start gap-4 p-4">
        <h1 className="text-[24px] font-extrabold">Pedido #{order.number}</h1>
        <p className="text-[18px] text-stone-300">Esse pedido já foi encerrado e não pode mais ser editado.</p>
        <Link href="/admin" className="flex min-h-[56px] items-center rounded-2xl bg-orange-500 px-5 text-[18px] font-extrabold text-stone-900">
          Voltar para a fila
        </Link>
        <div className="mt-6 w-full border-t border-stone-800 pt-6">
          <DeleteOrderButton id={order.id} number={order.number} variant="full" />
        </div>
      </div>
    )
  }

  return (
    <OrderForm
      catalog={catalog}
      initial={fromQueueOrder(order)}
      editing={{ id: order.id, number: order.number, stage: order.stage }}
      voiceEnabled={Boolean(process.env.GEMINI_API_KEY)}
    />
  )
}
