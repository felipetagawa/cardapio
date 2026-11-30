import { loadCatalog } from "@/lib/catalog"
import { getStoreOpen } from "@/lib/orders/service"
import { Header } from "../components/Header"
import { Menu } from "../components/Menu"
import { Footer } from "../components/Footer"

// Loja aberta/fechada e preços mudam a qualquer hora: sempre buscar na hora.
export const dynamic = "force-dynamic"

export default async function Home() {
  const [{ products }, storeOpen] = await Promise.all([loadCatalog(), getStoreOpen()])

  return (
    <main className={`min-h-screen ${storeOpen ? "pb-24" : "pb-8"}`}>
      <Header />
      {!storeOpen && (
        <div role="status" className="bg-red-600 text-white text-center font-bold text-lg px-4 py-3">
          Fechado agora
          <span className="block text-sm font-medium">Dá para ver o cardápio, mas os pedidos estão pausados.</span>
        </div>
      )}
      <Menu products={products} storeOpen={storeOpen} />
      {storeOpen && <Footer />}
    </main>
  )
}
