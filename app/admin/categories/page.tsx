import prisma from "@/lib/prisma"
import CategoryManager from "./CategoryManager"
import { requireSessionPage } from "@/lib/auth/requireSession"

export const revalidate = 0

export default async function CategoriesPage() {
    await requireSessionPage("/admin/categories")
    const categories = await prisma.category.findMany({
        orderBy: { order: "asc" }
    })

    return <CategoryManager categories={categories} />
}
