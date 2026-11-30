// Versão do programa da placa que o servidor oferece à estação (o arquivo fica em /firmware/<file>).
// O script de build do firmware reescreve este arquivo; null enquanto não há versão publicada.
export const LATEST_FIRMWARE: { version: string; file: string; sha256: string; size: number } | null = {
  version: "1.0.0",
  file: "estacao-1.0.0.bin",
  sha256: "72bd61c7d2ffb7f985c6f68e64d7e6da399c56d34cac9a8309b5c10450492604",
  size: 1384992,
}
