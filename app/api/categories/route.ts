import { NextResponse } from "next/server"
import prisma from "@/lib/prisma"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export async function GET() {
    try {
        const categories = await prisma.category.findMany({
            orderBy: { order: 'asc' }
        })
        return NextResponse.json(categories)
    } catch {
        return NextResponse.json({ error: "Error" }, { status: 500 })
    }
}

export async function POST(req: Request) {
    const denied = await rejectWithoutSession()
    if (denied) return denied
    try {
        const { name } = await req.json()
        const category = await prisma.category.create({
            data: {
                name,
                slug: String(name)
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, ''),
            }
        })
        return NextResponse.json(category)
    } catch {
        return NextResponse.json({ error: "Error" }, { status: 500 })
    }
}
