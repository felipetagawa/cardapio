import prisma from "@/lib/prisma"

// Apaga pedidos e configurações entre testes; o cardápio fica.
export async function resetOrders() {
  await prisma.printJob.deleteMany()
  await prisma.orderItemExtra.deleteMany()
  await prisma.orderItem.deleteMany()
  await prisma.orderChange.deleteMany()
  await prisma.order.deleteMany()
  await prisma.storeSetting.deleteMany()
}

// Apaga aparelhos e códigos de liberação (e o contador de senha errada, que fica em StoreSetting).
export async function resetDevices() {
  await prisma.deviceCode.deleteMany()
  await prisma.device.deleteMany()
  await prisma.storeSetting.deleteMany()
}

// Apaga a fila de impressão e as estações pareadas.
export async function resetPrinting() {
  await prisma.printJob.deleteMany()
  await prisma.printStation.deleteMany()
}

// Apaga as conversas do WhatsApp e, junto, os pedidos e as configurações.
export async function resetWhatsapp() {
  await prisma.waMessage.deleteMany()
  await prisma.waConversation.deleteMany()
  await resetOrders()
}
