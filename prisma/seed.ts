import { PrismaClient } from '@prisma/client'
import { seedCatalog } from './seedCatalog'

const prisma = new PrismaClient()

async function main() {
    if ((await prisma.order.count()) > 0 && process.env.SEED_FORCE !== '1') {
        throw new Error('Já existem pedidos neste banco. O seed apagaria o cardápio; use SEED_FORCE=1 para forçar.')
    }
    await seedCatalog(prisma)
    console.log('Database seeded!')
}

main()
    .catch((e) => {
        console.error(e)
        process.exit(1)
    })
    .finally(async () => {
        await prisma.$disconnect()
    })
