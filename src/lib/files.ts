import { t } from '../i18n/index.ts'
import type { Attachment } from '../types'
import { isPdf, readPdf } from './pdf.ts'

const MAX_SIDE = 1600
const MAX_TEXT = 400_000

const unsupported = (file: File) => new Error(t('"{name}": only images, PDFs and text files are supported', { name: file.name }))

/** Shrinks images, loads text files whole and has the server read PDFs. The model cannot read anything else. */
export async function readAttachment(file: File): Promise<Attachment> {
  if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
    return { name: file.name, kind: 'image', data: await shrink(file) }
  }
  if (isPdf(file)) return readPdf(file, () => encode(file))
  if (/^(video|audio)\/|zip/.test(file.type)) throw unsupported(file)
  if (file.size > MAX_TEXT) throw new Error(t('The file "{name}" is too large (limit 400 kB)', { name: file.name }))
  let data: string
  try {
    data = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw unsupported(file)
  }
  if (data.includes('\0') || data.startsWith('%PDF-')) throw unsupported(file)
  return { name: file.name, kind: 'text', data }
}

const encode = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error(t('The file could not be read.')))
    reader.readAsDataURL(file)
  })

async function shrink(file: File) {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(t('Could not read the image "{name}"', { name: file.name }))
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
