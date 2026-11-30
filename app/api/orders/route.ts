import { NextResponse } from "next/server"

// Provisório até a Tarefa 10 (novo fluxo de pedidos).
export async function POST() {
    return NextResponse.json({ error: "Em atualização" }, { status: 503 })
}
