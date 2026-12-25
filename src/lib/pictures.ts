import type { Attachment } from '../types.ts'

/** The size to draw a picture in: as large as fits, never enlarged, and never too thin to tap. */
export function fit({ width = 4, height = 3 }: { width?: number; height?: number }, room: { width: number; height: number }) {
  const scale = Math.min(1, room.width / width, room.height / height)
  return { width: Math.max(44, Math.round(width * scale)), height: Math.max(44, Math.round(height * scale)) }
}

/** The site a picture comes from, for the user who decides whether to load it. */
export const siteOf = (url = '') => /^https:\/\/([^/?#]+)/.exec(url)?.[1] ?? ''

export const isStoredImage = (file: Attachment) => Boolean(file.image && !file.data)
export const isRemovedImage = (file: Attachment) => file.state === 'removed'
export const isViewableImage = (file: Attachment) => Boolean(file.data || file.image || file.state === 'removed')

export function captionOf(files: Attachment[], text?: string) {
  const given = text?.trim() ?? ''
  if (given) return given
  const viewable = files.filter(isViewableImage)
  if (viewable.length === 0) return ''
  const names = [...new Set(viewable.map(({ name }) => name.trim()).filter((name) => name && name !== 'Image'))]
  return names.join(' · ')
}

export function stepIndex(current: number, delta: number, total: number) {
  if (total <= 0) return 0
  return (((current + delta) % total) + total) % total
}

const DECK = [
  { rotate: 0, x: 0, y: 0, scale: 1 },
  { rotate: 4, x: 10, y: 4, scale: 0.97 },
  { rotate: -4.5, x: -9, y: 7, scale: 0.94 },
  { rotate: 6.5, x: 15, y: 10, scale: 0.91 },
] as const

export function cardOffset(position: number, total: number) {
  const capped = Math.min(Math.max(position, 0), DECK.length - 1)
  const base = DECK[capped]
  return { ...base, zIndex: Math.max(1, Math.min(total, DECK.length) - capped) }
}

export function bufferToDataUrl(data: ArrayBuffer, type: string) {
  const bytes = new Uint8Array(data)
  let binary = ''
  const chunk = 0x8000
  for (let at = 0; at < bytes.length; at += chunk) {
    binary += String.fromCharCode(...bytes.subarray(at, at + chunk))
  }
  return `data:${type};base64,${btoa(binary)}`
}
