"use client"
import { useState } from "react"
import { Category } from "@prisma/client"
import { Plus, Trash2, Save, X, Edit } from "lucide-react"
import { useRouter } from "next/navigation"

export default function CategoryManager({ categories }: { categories: Category[] }) {
    const router = useRouter()
    const [isCreating, setIsCreating] = useState(false)
    const [editingId, setEditingId] = useState<number | null>(null)
    const [newCategoryName, setNewCategoryName] = useState("")
    const [editName, setEditName] = useState("")
    const [isLoading, setIsLoading] = useState(false)

    const handleCreate = async () => {
        if (!newCategoryName.trim()) return
        setIsLoading(true)
        try {
            await fetch("/api/categories", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: newCategoryName })
            })
            setNewCategoryName("")
            setIsCreating(false)
            router.refresh()
        } catch {
            alert("Erro ao criar categoria")
        } finally {
            setIsLoading(false)
        }
    }

    const handleDelete = async (id: number) => {
        if (!confirm("Excluir categoria? Produtos nela podem ficar sem categoria.")) return
        try {
            await fetch(`/api/categories/${id}`, { method: "DELETE" })
            router.refresh()
        } catch {
            alert("Erro ao excluir")
        }
    }

    const startEdit = (cat: Category) => {
        setEditingId(cat.id)
        setEditName(cat.name)
    }

    const handleUpdate = async () => {
        if (!editingId || !editName.trim()) return
        setIsLoading(true)
        try {
            await fetch(`/api/categories/${editingId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: editName })
            })
            setEditingId(null)
            router.refresh()
        } catch {
            alert("Erro ao atualizar")
        } finally {
            setIsLoading(false)
        }
    }

    const field = "min-h-[48px] min-w-0 flex-1 rounded-xl border border-stone-700 bg-stone-950 px-3 text-[17px] text-stone-50 placeholder:text-stone-500"
    const iconBtn = "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-700 disabled:opacity-60"

    return (
        <div className="flex flex-col gap-4 px-4 py-4">
            <h1 className="text-[30px] font-extrabold leading-tight tracking-tight">Categorias</h1>

            <div className="flex gap-2 rounded-2xl border border-stone-800 bg-stone-900 p-3">
                <input
                    value={newCategoryName}
                    onChange={e => setNewCategoryName(e.target.value)}
                    placeholder="Nome da nova categoria"
                    aria-label="Nome da nova categoria"
                    className={field}
                />
                <button
                    onClick={handleCreate}
                    disabled={isLoading || !newCategoryName.trim()}
                    aria-label="Adicionar categoria"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-stone-900 disabled:opacity-60"
                >
                    <Plus size={24} strokeWidth={2.8} aria-hidden="true" />
                </button>
            </div>

            <ul className="flex flex-col gap-2">
                {categories.map(cat => (
                    <li key={cat.id} className="flex items-center justify-between gap-2 rounded-2xl border border-stone-800 bg-stone-900 p-3">
                        {editingId === cat.id ? (
                            <div className="flex min-w-0 flex-1 gap-2">
                                <input
                                    value={editName}
                                    onChange={e => setEditName(e.target.value)}
                                    aria-label="Novo nome da categoria"
                                    className={field}
                                    autoFocus
                                />
                                <button onClick={handleUpdate} disabled={isLoading} aria-label="Salvar" className={`${iconBtn} bg-orange-500 text-stone-900`}><Save size={20} aria-hidden="true" /></button>
                                <button onClick={() => setEditingId(null)} aria-label="Cancelar" className={`${iconBtn} text-stone-300`}><X size={20} aria-hidden="true" /></button>
                            </div>
                        ) : (
                            <>
                                <span className="min-w-0 flex-1 truncate text-[17px] font-bold text-stone-50">{cat.name}</span>
                                <div className="flex gap-2">
                                    <button onClick={() => startEdit(cat)} aria-label={`Editar ${cat.name}`} className={`${iconBtn} text-stone-100`}>
                                        <Edit size={20} aria-hidden="true" />
                                    </button>
                                    <button onClick={() => handleDelete(cat.id)} aria-label={`Excluir ${cat.name}`} className={`${iconBtn} text-red-300`}>
                                        <Trash2 size={20} aria-hidden="true" />
                                    </button>
                                </div>
                            </>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    )
}
