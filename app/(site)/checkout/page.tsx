import { loadCatalog } from "@/lib/catalog"
import { extrasFor } from "@/lib/domain/extras"
import { getStoreOpen } from "@/lib/orders/service"
import { CheckoutClient } from "../../components/CheckoutClient"

// Loja aberta/fechada e preços mudam a qualquer hora: sempre buscar na hora.
export const dynamic = "force-dynamic"

export default async function Checkout() {
    const [{ products, extras }, storeOpen] = await Promise.all([loadCatalog(), getStoreOpen()])

    return (
        <CheckoutClient
            products={products.map((p) => ({
                id: p.id,
                name: p.name,
                price: p.price,
                allowExtras: p.allowExtras,
                ingredients: p.ingredients,
                // Só os acréscimos do cardápio (os "só no painel" ficam de fora) que valem para este produto.
                extraIds: extrasFor(p, extras).filter((e) => e.showInLink).map((e) => e.id),
            }))}
            availableExtras={extras.filter((e) => e.showInLink).map((e) => ({ id: e.id, name: e.name, price: e.price }))}
            storeOpen={storeOpen}
        />
    )
}
