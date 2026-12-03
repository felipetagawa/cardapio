"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Category, Product } from "@prisma/client"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"

interface ProductFormProps {
    categories: Category[]
    product?: Product
}

const GRID_COLUMNS = [
    { value: "0", label: "0 · Puro" },
    { value: "1", label: "1 · c/ Mussarela" },
    { value: "2", label: "2 · c/ Cheddar" },
    { value: "3", label: "3 · c/ Catupiry" }
]

const label = "flex flex-col gap-1.5 text-[14px] font-bold text-stone-300"
const field = "min-h-[48px] w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-[17px] font-normal text-stone-50 placeholder:text-stone-500"

export default function ProductForm({ categories, product }: ProductFormProps) {
    const router = useRouter()
    const isEditing = !!product
    const [isLoading, setIsLoading] = useState(false)

    const [formData, setFormData] = useState({
        name: product?.name || "",
        description: product?.description || "",
        ingredients: (product?.ingredients ?? []).join(", "),
        price: product?.price?.toString() || "",
        categoryId: product?.categoryId?.toString() || "",
        gridRow: product?.gridRow || "",
        gridCol: product?.gridCol?.toString() || ""
    })

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setIsLoading(true)

        try {
            const url = isEditing ? `/api/products/${product.id}` : "/api/products"
            const method = isEditing ? "PUT" : "POST"

            const body = {
                ...formData,
                price: parseFloat(formData.price),
                categoryId: parseInt(formData.categoryId)
            }

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body)
            })

            if (!res.ok) throw new Error("Erro ao salvar")

            router.push("/admin/products")
            router.refresh()
        } catch (error) {
            alert("Erro ao salvar produto")
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <div className="flex flex-col gap-4 px-4 py-4">
            <Link href="/admin/products" className="flex min-h-[44px] items-center gap-2 self-start text-[16px] font-bold text-stone-300">
                <ArrowLeft size={20} aria-hidden="true" /> Voltar
            </Link>

            <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">{isEditing ? "Editar produto" : "Novo produto"}</h1>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <label className={label}>
                    Nome do produto
                    <input
                        required
                        value={formData.name}
                        onChange={e => setFormData({ ...formData, name: e.target.value })}
                        className={field}
                        placeholder="Ex: Pastel de Carne"
                    />
                </label>

                <label className={label}>
                    Descrição
                    <textarea
                        value={formData.description}
                        onChange={e => setFormData({ ...formData, description: e.target.value })}
                        className={`${field} min-h-[96px] py-3`}
                        placeholder="Ingredientes, detalhes..."
                    />
                </label>

                <label className={label}>
                    Ingredientes
                    <input
                        value={formData.ingredients}
                        onChange={e => setFormData({ ...formData, ingredients: e.target.value })}
                        className={field}
                        placeholder="Ex: Presunto, mussarela, tomate"
                    />
                    <span className="text-[13px] font-normal text-stone-400">
                        Separados por vírgula. Viram os botões de &quot;Tirar&quot; (sem tomate, sem cebola) no pedido.
                    </span>
                </label>

                <div className="grid grid-cols-2 gap-3">
                    <label className={label}>
                        Preço (R$)
                        <input
                            required
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            value={formData.price}
                            onChange={e => setFormData({ ...formData, price: e.target.value })}
                            className={field}
                            placeholder="0.00"
                        />
                    </label>
                    <label className={label}>
                        Categoria
                        <select
                            required
                            value={formData.categoryId}
                            onChange={e => setFormData({ ...formData, categoryId: e.target.value })}
                            className={field}
                        >
                            <option value="">Selecione...</option>
                            {categories.map(cat => (
                                <option key={cat.id} value={cat.id}>
                                    {cat.name}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <fieldset className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900 p-3.5">
                    <legend className="px-1 text-[13px] font-bold uppercase tracking-wider text-stone-400">Grade do Lançar</legend>
                    <p className="text-[14px] text-stone-400">Deixe em branco se o produto não entra na grade de sabores.</p>
                    <label className={label}>
                        Linha (recheio)
                        <input
                            value={formData.gridRow}
                            onChange={e => setFormData({ ...formData, gridRow: e.target.value })}
                            className={field}
                            placeholder="Ex: Carne moída"
                        />
                    </label>
                    <label className={label}>
                        Coluna (versão)
                        <select
                            value={formData.gridCol}
                            onChange={e => setFormData({ ...formData, gridCol: e.target.value })}
                            className={field}
                        >
                            <option value="">Sem coluna</option>
                            {GRID_COLUMNS.map(c => (
                                <option key={c.value} value={c.value}>{c.label}</option>
                            ))}
                        </select>
                    </label>
                </fieldset>

                <button
                    type="submit"
                    disabled={isLoading}
                    className="mt-2 min-h-[56px] w-full rounded-2xl bg-orange-500 text-[19px] font-extrabold text-stone-900 disabled:opacity-60"
                >
                    {isEditing ? "Salvar alterações" : "Criar produto"}
                </button>
            </form>
        </div>
    )
}
