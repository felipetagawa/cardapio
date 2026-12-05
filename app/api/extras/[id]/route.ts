import { NextResponse } from "next/server"
import prisma from "@/lib/prisma"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export async function PUT(req: Request, { params }: { params: { id: string } }) {
    const denied = await rejectWithoutSession()
    if (denied) return denied
    try {
        const { name, price, description, categoryId, showInLink } = await req.json()
        const id = parseInt(params.id)

        const extra = await prisma.extra.update({
            where: { id },
            data: {
                name,
                price: parseFloat(price),
                description,
                categoryId: parseInt(categoryId),
                ...(typeof showInLink === "boolean" ? { showInLink } : {}),
            }
        })

        return NextResponse.json(extra)
    } catch (e) {
        return NextResponse.json({ error: "Error updating extra" }, { status: 500 })
    }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
    const denied = await rejectWithoutSession()
    if (denied) return denied
    try {
        const id = parseInt(params.id)

        await prisma.extra.delete({
            where: { id }
        })

        return NextResponse.json({ success: true })
    } catch (e) {
        return NextResponse.json({ error: "Error deleting extra" }, { status: 500 })
    }
}
