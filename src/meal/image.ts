// Prepara la foto del piatto prima dell'invio: la riduce (le foto del telefono pesano 3-8 MB, all'IA ne
// bastano ~150 KB) e la rimette dritta. Così costa meno, è più veloce e consuma meno dati.

/** Lato massimo, in pixel, della foto inviata. */
export const MAX_SIDE = 1024
export const JPEG_QUALITY = 0.8

/** Dimensioni ridotte in modo che il lato lungo non superi `max` (mai ingrandire). */
export function fitWithin(width: number, height: number, max: number = MAX_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= max) return { width, height }
  const scale = max / longest
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export interface PreparedImage {
  /** Base64 senza il prefisso "data:...". */
  base64: string
  mediaType: 'image/jpeg'
  /** Indirizzo temporaneo per mostrare l'anteprima: va liberato con URL.revokeObjectURL. */
  previewUrl: string
}

export class ImageError extends Error {
  constructor() {
    super('Non riesco a leggere questa foto. Prova con un’altra.')
    this.name = 'ImageError'
  }
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  if (!file.type.startsWith('image/')) throw new ImageError()
  let bitmap: ImageBitmap
  try {
    // "from-image": rispetta l'orientamento della foto (altrimenti i verticali risultano ruotati)
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new ImageError()
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ImageError()
    ctx.drawImage(bitmap, 0, 0, width, height)

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    if (!blob) throw new ImageError()
    const base64 = await blobToBase64(blob)
    return { base64, mediaType: 'image/jpeg', previewUrl: URL.createObjectURL(blob) }
  } finally {
    bitmap.close()
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new ImageError())
    reader.onload = () => {
      const result = String(reader.result)
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.readAsDataURL(blob)
  })
}
