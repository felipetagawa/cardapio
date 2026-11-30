"use client"

import { useState } from "react"

function safeNext(): string {
    const next = new URLSearchParams(window.location.search).get("next")
    return next && next.startsWith("/") && !next.startsWith("//") ? next : "/admin"
}

export default function LoginPage() {
    const [password, setPassword] = useState("")
    const [error, setError] = useState("")
    const [loading, setLoading] = useState(false)

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault()
        setLoading(true)
        setError("")
        try {
            const res = await fetch("/api/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password }),
            })
            if (res.ok) {
                window.location.href = safeNext()
                return
            }
            const data = await res.json().catch(() => null)
            setError(data?.error ?? "Não foi possível entrar")
        } catch {
            setError("Sem conexão. Tente de novo.")
        }
        setPassword("")
        setLoading(false)
    }

    return (
        <div className="min-h-screen bg-[#0c0a09] flex items-center justify-center p-4">
            <div className="bg-[#1c1917] rounded-2xl p-8 w-full max-w-md">
                <div className="text-center mb-8">
                    <h1 className="text-3xl font-bold text-white mb-2">Japa Pastel</h1>
                    <p className="text-stone-400">Área Administrativa</p>
                </div>

                <form onSubmit={handleLogin} className="space-y-6">
                    <div>
                        <label htmlFor="password" className="block text-base font-medium text-stone-300 mb-2">
                            Senha de Acesso
                        </label>
                        <input
                            id="password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full h-14 rounded-xl bg-[#0c0a09] border border-stone-700 px-4 text-lg text-white focus:outline-none focus:ring-2 focus:ring-[#f97316]"
                            placeholder="Digite a senha"
                            autoFocus
                            required
                        />
                        {error && <p role="alert" className="mt-3 text-base text-red-400">{error}</p>}
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full h-14 bg-[#f97316] text-stone-950 text-lg font-bold rounded-xl disabled:opacity-60"
                    >
                        {loading ? "Entrando..." : "Entrar"}
                    </button>
                </form>

                <div className="mt-6 text-center">
                    <a href="/" className="text-base text-stone-400 hover:text-stone-200">
                        ← Voltar para o cardápio
                    </a>
                </div>
            </div>
        </div>
    )
}
