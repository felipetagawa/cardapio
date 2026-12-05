import { loadCatalog } from "@/lib/catalog"
import { getStoreOpen } from "@/lib/orders/service"
import { nextOpeningLabel } from "@/lib/domain/storeHours"
import { Header } from "../components/Header"
import { Menu } from "../components/Menu"
import { Footer } from "../components/Footer"

// Loja aberta/fechada e preços mudam a qualquer hora: sempre buscar na hora.
export const dynamic = "force-dynamic"

export default async function Home() {
  const [{ products, extras }, storeOpen] = await Promise.all([loadCatalog(), getStoreOpen()])
  const reopens = storeOpen ? null : nextOpeningLabel(new Date())

  return (
    <main className={`min-h-screen ${storeOpen ? "pb-4" : "pb-10"}`}>
      <Header storeOpen={storeOpen} />
      {!storeOpen && (
        <div role="status" className="bg-jp-red text-white px-4 py-3.5">
          <p className="font-display font-semibold text-2xl leading-tight">Fechado agora</p>
          <p className="text-[15px]">
            {reopens && `${reopens}. `}Dá para olhar o cardápio, mas os pedidos estão pausados.
          </p>
        </div>
      )}
      <Menu products={products} extras={extras.filter((e) => e.showInLink)} storeOpen={storeOpen} />
      {storeOpen && <Footer />}
    </main>
  )
}
