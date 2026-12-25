import { receiveSnap } from "@/lib/shortcut/process"

/** O print do começo ao fim: espera a leitura, que em produção acontece depois da resposta. */
export async function processSnap(...args: Parameters<typeof receiveSnap>): Promise<string> {
  const { notice, reading } = await receiveSnap(...args)
  return reading ?? notice
}
