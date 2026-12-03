import { NextResponse } from "next/server"
import prisma from "@/lib/prisma"
import { parseProductGrid } from "@/lib/domain/productGrid"
import { parseIngredients } from "@/lib/domain/removals"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export async function POST(req: Request) {
    const denied = await rejectWithoutSession()
    if (denied) return denied
    try {
        const body = await req.json()
        const { name, description, price, categoryId } = body
        const grid = parseProductGrid(body)
        const ingredients = parseIngredients(body.ingredients)

        const product = await prisma.product.create({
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
    } catch (e) {
        console.error(e)
        return NextResponse.json({ error: "Error" }, { status: 500 })
    }
}
