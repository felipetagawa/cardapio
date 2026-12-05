import { NextResponse } from "next/server"
import prisma from "@/lib/prisma"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export async function GET() {
    try {
        const extras = await prisma.extra.findMany({
            include: { category: true },
            orderBy: { id: 'asc' }
        })
        return NextResponse.json(extras)
    } catch (e) {
        return NextResponse.json({ error: "Error fetching extras" }, { status: 500 })
    }
}

export async function POST(req: Request) {
    const denied = await rejectWithoutSession()
    if (denied) return denied
    try {
        const { name, price, description, categoryId, showInLink } = await req.json()

        const extra = await prisma.extra.create({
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
        return NextResponse.json({ error: "Error creating extra" }, { status: 500 })
    }
}
