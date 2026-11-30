import prisma from "@/lib/prisma"
import ProductForm from "../ProductForm"
import { requireSessionPage } from "@/lib/auth/requireSession"

export const revalidate = 0

export default async function NewProductPage() {
    await requireSessionPage("/admin/products/new")
    const categories = await prisma.category.findMany({ orderBy: { order: "asc" } })
    return <ProductForm categories={categories} />
}
