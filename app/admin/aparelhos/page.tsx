import { requireSessionPage } from "@/lib/auth/requireSession"
import { DevicesScreen } from "./DevicesScreen"

export const dynamic = "force-dynamic"

export default async function DevicesPage() {
  await requireSessionPage("/admin/aparelhos")
  return <DevicesScreen />
}
