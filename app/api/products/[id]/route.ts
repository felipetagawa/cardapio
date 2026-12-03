import { NextResponse } from "next/server"
import prisma from "@/lib/prisma"
import { parseProductGrid } from "@/lib/domain/productGrid"
import { parseIngredients } from "@/lib/domain/removals"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export async function PUT(req: Request, { params }: { params: { id: string } }) {
    const denied = await rejectWithoutSession()
    if (denied) return denied
    try {
        const body = await req.json()
        const { name, description, price, categoryId } = body
        const grid = parseProductGrid(body)
        const ingredients = parseIngredients(body.ingredients)

        const product = await prisma.product.update({
            where: { id: parseInt(params.id) },
            data: {
                name,
                description,
                price,
                categoryId,
                ...(ingredients !== undefined ? { ingredients } : {}),
                ...grid
            }
        })
        return NextResponse.json(product)
    } catch {
        return NextResponse.json({ error: "Error" }, { status: 500 })
    }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
    const denied = await rejectWithoutSession()
    if (denied) return denied
    try {
        await prisma.product.delete({
            where: { id: parseInt(params.id) }
        })
        return NextResponse.json({ success: true })
    } catch {
        return NextResponse.json({ error: "Error" }, { status: 500 })
    }
}
