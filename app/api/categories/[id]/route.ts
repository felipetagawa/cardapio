import { NextResponse } from "next/server"
import prisma from "@/lib/prisma"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export async function PUT(req: Request, { params }: { params: { id: string } }) {
    const denied = await rejectWithoutSession()
    if (denied) return denied
    try {
        const { name } = await req.json()
        const category = await prisma.category.update({
            where: { id: parseInt(params.id) },
            data: { name }
        })
        return NextResponse.json(category)
    } catch {
        return NextResponse.json({ error: "Error" }, { status: 500 })
    }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
    const denied = await rejectWithoutSession()
    if (denied) return denied
    try {
        await prisma.category.delete({
            where: { id: parseInt(params.id) }
        })
        return NextResponse.json({ success: true })
    } catch {
        return NextResponse.json({ error: "Error" }, { status: 500 })
    }
}
