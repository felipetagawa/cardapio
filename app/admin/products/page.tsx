import prisma from "@/lib/prisma"
import ProductList from "./ProductList"
import { requireSessionPage } from "@/lib/auth/requireSession"

export const revalidate = 0

export default async function ProductsPage() {
    await requireSessionPage("/admin/products")
    const products = await prisma.product.findMany({
        include: { category: true },
        orderBy: { name: "asc" }
    })

    return <ProductList products={products} />
}
