"use client"

import { useState, useEffect } from "react"
import { toast } from "react-toastify"
import { Extra, Category } from "@prisma/client"

interface ExtraFormProps {
    initialData?: Extra
    onSuccess: () => void
    onCancel: () => void
}

export function ExtraForm({ initialData, onSuccess, onCancel }: ExtraFormProps) {
    const [name, setName] = useState(initialData?.name || "")
    const [price, setPrice] = useState(initialData?.price.toString() || "")
    const [description, setDescription] = useState(initialData?.description || "")
    const [categoryId, setCategoryId] = useState(initialData?.categoryId.toString() || "")
    const [categories, setCategories] = useState<Category[]>([])
    const [showInLink, setShowInLink] = useState(initialData?.showInLink ?? true)

    useEffect(() => {
        // Fetch categories for selection
        fetch("/api/categories") // We might need a GET /api/categories endpoint. 
            // Wait, current categories route is POST only? Let's check.
            // If POST only, I need to fix that or use products to derive categories? 
            // Requirement said: "Ensure Category selection is available".
            // I should check /api/categories route. I did view it earlier and it was POST only.
            // I will need to ADD GET to /api/categories/route.ts or create a new one.
            // For now, let's assume I fix it.
            .then(res => res.json())
            .then(data => {
                if (Array.isArray(data)) setCategories(data)
            })
            .catch(console.error)
    }, [])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        const payload = {
            name,
            price: parseFloat(price),
            description,
            categoryId: parseInt(categoryId),
            showInLink,
        }

        try {
            const url = initialData ? `/api/extras/${initialData.id}` : "/api/extras"
            const method = initialData ? "PUT" : "POST"

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            })

            if (!res.ok) throw new Error("Erro ao salvar")

            toast.success("Salvo com sucesso!")
            onSuccess()
        } catch (e) {
            toast.error("Erro ao salvar")
        }
    }

    const label = "flex flex-col gap-1.5 text-[14px] font-bold text-stone-300"
    const field = "min-h-[48px] w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-[17px] font-normal text-stone-50 placeholder:text-stone-500"

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <h2 className="text-[24px] font-extrabold leading-tight">{initialData ? "Editar" : "Novo"} acréscimo</h2>

            <label className={label}>
                Nome
                <input className={field} value={name} onChange={e => setName(e.target.value)} required />
            </label>

            <label className={label}>
                Preço (R$)
                <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    className={field}
                    value={price}
                    onChange={e => setPrice(e.target.value)}
                    required
                />
            </label>

            <label className={label}>
                Descrição
                <input className={field} value={description} onChange={e => setDescription(e.target.value)} />
            </label>

            <label className={label}>
                Categoria
                <select className={field} value={categoryId} onChange={e => setCategoryId(e.target.value)} required>
                    <option value="">Selecione...</option>
                    {categories.map(cat => (
                        <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                </select>
            </label>

            <label className="flex min-h-[56px] items-center gap-3 rounded-xl border border-stone-700 bg-stone-900 px-3 text-[16px] font-bold text-stone-100">
                <input
                    type="checkbox"
                    className="h-6 w-6 accent-orange-500"
                    checked={showInLink}
                    onChange={(e) => setShowInLink(e.target.checked)}
                />
                <span className="flex flex-col">
                    Aparece no link do cliente
                    <span className="text-[13px] font-normal text-stone-400">Desmarcado: só vocês lançam no painel</span>
                </span>
            </label>

            <div className="grid grid-cols-2 gap-2 pt-2">
                <button type="button" onClick={onCancel} className="min-h-[56px] rounded-xl border border-stone-700 text-[17px] font-bold text-stone-100">
                    Cancelar
                </button>
                <button type="submit" className="min-h-[56px] rounded-xl bg-orange-500 text-[17px] font-extrabold text-stone-900">
                    Salvar
                </button>
            </div>
        </form>
    )
}
