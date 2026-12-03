import { loadCatalog } from "@/lib/catalog"
import { getStoreOpen } from "@/lib/orders/service"
import { CheckoutClient } from "../../components/CheckoutClient"

// Loja aberta/fechada e preços mudam a qualquer hora: sempre buscar na hora.
export const dynamic = "force-dynamic"

export default async function Checkout() {
    const [{ products, extras }, storeOpen] = await Promise.all([loadCatalog(), getStoreOpen()])

    return (
        <CheckoutClient
            products={products.map((p) => ({ id: p.id, name: p.name, price: p.price, allowExtras: p.allowExtras, ingredients: p.ingredients }))}
            availableExtras={extras}
            storeOpen={storeOpen}
        />
    )
}
