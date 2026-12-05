"use client"

import { useState, useEffect } from "react"
import { ExtraForm } from "./ExtraForm"
import { Extra, Category } from "@prisma/client"
import { Trash, Edit, Plus } from "lucide-react"
import { formatBRL } from "@/lib/domain/format"
import { toast } from "react-toastify"

type ExtraWithCategory = Extra & { category: Category | null }

export default function ExtrasPage() {
    const [extras, setExtras] = useState<ExtraWithCategory[]>([])
    const [isFormOpen, setIsFormOpen] = useState(false)
    const [editingExtra, setEditingExtra] = useState<Extra | undefined>(undefined)

    const fetchExtras = async () => {
        try {
            const res = await fetch("/api/extras")
            const data = await res.json()
            if (Array.isArray(data)) setExtras(data)
        } catch (e) {
            console.error("Failed to fetch extras")
        }
    }

    useEffect(() => {
        fetchExtras()
    }, [])

    const handleCreate = () => {
        setEditingExtra(undefined)
        setIsFormOpen(true)
    }

    const handleEdit = (extra: Extra) => {
        setEditingExtra(extra)
        setIsFormOpen(true)
    }

    const handleDelete = async (id: number) => {
        if (!confirm("Tem certeza que deseja excluir?")) return

        try {
            const res = await fetch(`/api/extras/${id}`, { method: "DELETE" })
            if (!res.ok) throw new Error("Erro ao excluir")
            toast.success("Excluído com sucesso")
            fetchExtras()
        } catch (e) {
            toast.error("Erro ao excluir")
        }
    }

    const handleFormSuccess = () => {
        setIsFormOpen(false)
        fetchExtras()
    }

    return (
        <div className="flex flex-col gap-4 px-4 py-4">
            {isFormOpen ? (
                <ExtraForm
                    initialData={editingExtra}
                    onSuccess={handleFormSuccess}
                    onCancel={() => setIsFormOpen(false)}
                />
            ) : (
                <>
                    <h1 className="text-[30px] font-extrabold leading-tight tracking-tight">Acréscimos</h1>
                    <button
                        onClick={handleCreate}
                        className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-orange-500 text-[17px] font-extrabold text-stone-900"
                    >
                        <Plus size={20} strokeWidth={2.8} aria-hidden="true" /> Novo acréscimo
                    </button>

                    <ul className="flex flex-col gap-2">
                        {extras.map(extra => (
                            <li key={extra.id} className="flex items-center gap-2 rounded-2xl border border-stone-800 bg-stone-900 p-3">
                                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                    <span className="truncate text-[17px] font-bold text-stone-50">{extra.name}</span>
                                    <span className="truncate text-[14px] text-stone-400">
                                        {extra.category?.name || "Sem categoria"} · {formatBRL(extra.price)}
                                        {extra.showInLink === false && " · só no painel"}
                                    </span>
                                </div>
                                <button
                                    onClick={() => handleEdit(extra)}
                                    aria-label={`Editar ${extra.name}`}
                                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-700 text-stone-100"
                                >
                                    <Edit size={20} aria-hidden="true" />
                                </button>
                                <button
                                    onClick={() => handleDelete(extra.id)}
                                    aria-label={`Excluir ${extra.name}`}
                                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-700 text-red-300"
                                >
                                    <Trash size={20} aria-hidden="true" />
                                </button>
                            </li>
                        ))}

                        {extras.length === 0 && (
                            <li className="py-10 text-center text-[17px] text-stone-400">Nenhum acréscimo cadastrado.</li>
                        )}
                    </ul>
                </>
            )}
        </div>
    )
}
