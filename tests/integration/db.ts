import prisma from "@/lib/prisma"

// Apaga pedidos e configurações entre testes; o cardápio fica.
export async function resetOrders() {
  await prisma.orderItemExtra.deleteMany()
  await prisma.orderItem.deleteMany()
  await prisma.orderChange.deleteMany()
  await prisma.order.deleteMany()
  await prisma.storeSetting.deleteMany()
}
