"use client"
import Link from "next/link"
import { Product, Category } from "@prisma/client"
import { Plus, Pencil, Trash2 } from "lucide-react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { formatBRL } from "@/lib/domain/format"

type ProductWithCategory = Product & { category: Category | null }

export default function ProductList({ products }: { products: ProductWithCategory[] }) {
    const router = useRouter()
    const [isDeleting, setIsDeleting] = useState(false)
    const [searchTerm, setSearchTerm] = useState("")

    const filteredProducts = products.filter(product =>
        product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (product.category?.name || "").toLowerCase().includes(searchTerm.toLowerCase())
    )

    const handleDelete = async (id: number) => {
        if (!confirm("Tem certeza que deseja excluir este produto?")) return

        setIsDeleting(true)
        try {
            await fetch(`/api/products/${id}`, { method: "DELETE" })
            router.refresh()
        } catch (error) {
            alert("Erro ao excluir produto")
        } finally {
            setIsDeleting(false)
        }
    }

    return (
        <div className="flex flex-col gap-4 px-4 py-4">
            <div className="flex flex-col gap-0.5">
                <h1 className="text-[30px] font-extrabold leading-tight tracking-tight">Produtos</h1>
                <span className="text-[13px] font-medium text-stone-400">{products.length} cadastrados</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
                <Link
                    href="/admin/categories"
                    className="flex min-h-[56px] items-center justify-center rounded-xl border border-stone-700 px-3 text-center text-[16px] font-bold text-stone-100"
                >
                    Categorias
                </Link>
                <Link
                    href="/admin/products/new"
                    className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-orange-500 px-3 text-[17px] font-extrabold text-stone-900"
                >
                    <Plus size={20} strokeWidth={2.8} aria-hidden="true" /> Novo produto
                </Link>
            </div>

            <input
                type="search"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar produto ou categoria"
                aria-label="Buscar produto ou categoria"
                className="min-h-[48px] w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-[17px] text-stone-50 placeholder:text-stone-500"
            />

            <ul className="flex flex-col gap-2">
                {filteredProducts.length === 0 ? (
                    <li className="py-10 text-center text-[17px] text-stone-400">
                        {searchTerm ? "Nenhum produto encontrado." : "Nenhum produto cadastrado."}
                    </li>
                ) : (
                    filteredProducts.map(product => (
                        <li key={product.id} className="flex items-center gap-2 rounded-2xl border border-stone-800 bg-stone-900 p-3">
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="truncate text-[17px] font-bold text-stone-50">{product.name}</span>
                                <span className="truncate text-[14px] text-stone-400">
                                    {product.category?.name || "Sem categoria"} · {formatBRL(product.price)}
                                </span>
                            </div>
                            <Link
                                href={`/admin/products/${product.id}`}
                                aria-label={`Editar ${product.name}`}
                                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-700 text-stone-100"
                            >
                                <Pencil size={20} aria-hidden="true" />
                            </Link>
                            <button
                                onClick={() => handleDelete(product.id)}
                                disabled={isDeleting}
                                aria-label={`Excluir ${product.name}`}
                                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-700 text-red-300 disabled:opacity-60"
                            >
                                <Trash2 size={20} aria-hidden="true" />
                            </button>
                        </li>
                    ))
                )}
            </ul>
        </div>
    )
}
