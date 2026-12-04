// "Ler print": as imagens são reduzidas no navegador antes de subir (rápido e abaixo do limite da rota).

export const MAX_PRINTS = 3
export const PRINT_MAX_SIDE = 1600
const JPEG_QUALITY = 0.82
/** Imagem que não deu para reduzir ainda vai, se couber no limite da rota. */
const MAX_ORIGINAL_BYTES = 3 * 1024 * 1024

/** Tamanho com o lado maior em `max`, sem aumentar imagem pequena. */
export function fitWithin(width: number, height: number, max = PRINT_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** Mais que 3: usa os 3 primeiros; `dropped` é quantos ficaram de fora (para avisar). */
export function limitPrints<T>(files: T[]): { use: T[]; dropped: number } {
  return { use: files.slice(0, MAX_PRINTS), dropped: Math.max(0, files.length - MAX_PRINTS) }
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("imagem"))
    }
    img.src = url
  })
}

/** Imagem → JPEG com o lado maior em 1600 px (o navegador já gira pela orientação da foto). */
export async function shrinkPrint(file: Blob): Promise<Blob> {
  try {
    const img = await loadImage(file)
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight)
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx || width === 0) throw new Error("canvas")
    ctx.fillStyle = "#fff" // PNG com fundo transparente não fica preto no JPEG
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY))
    if (!blob) throw new Error("jpeg")
    return blob
  } catch {
    if (file.size <= MAX_ORIGINAL_BYTES && file.type.startsWith("image/")) return file
    throw new Error("Não deu para abrir essa imagem. Tente outro print.")
  }
}
