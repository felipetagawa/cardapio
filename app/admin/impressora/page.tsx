import { requireSessionPage } from "@/lib/auth/requireSession"
import { getPrinterStatus } from "@/lib/printing/admin"
import { PrinterScreen } from "./PrinterScreen"

export const dynamic = "force-dynamic"

export default async function PrinterPage() {
  await requireSessionPage("/admin/impressora")
  return <PrinterScreen initial={await getPrinterStatus(new Date())} />
}
