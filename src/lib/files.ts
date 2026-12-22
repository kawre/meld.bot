import type { Attachment } from '../types'

const MAX_SIDE = 1600
const MAX_TEXT = 400_000

const unsupported = (file: File) => new Error(`„${file.name}”: obsługiwane są obrazy i pliki tekstowe`)

/** Obrazy zmniejsza, pliki tekstowe wczytuje w całości. Reszty model nie przeczyta. */
export async function readAttachment(file: File): Promise<Attachment> {
  if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
    return { name: file.name, kind: 'image', data: await shrink(file) }
  }
  if (/^(video|audio)\/|pdf|zip/.test(file.type)) throw unsupported(file)
  if (file.size > MAX_TEXT) throw new Error(`Plik „${file.name}” jest za duży (limit 400 kB)`)
  let data: string
  try {
    data = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw unsupported(file)
  }
  if (data.includes('\0') || data.startsWith('%PDF-')) throw unsupported(file)
  return { name: file.name, kind: 'text', data }
}

async function shrink(file: File) {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(`Nie udało się odczytać obrazu „${file.name}”`)
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.86)
}
