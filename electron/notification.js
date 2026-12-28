import path from 'node:path'

const fallback = path.join(import.meta.dirname, 'icon.png')
const prefix = 'data:image/png;base64,'

export function desktopIcon(icon, nativeImage) {
  if (typeof icon !== 'string' || icon.length > 220000 || !icon.startsWith(prefix)) return fallback
  try {
    const png = Buffer.from(icon.slice(prefix.length), 'base64')
    if (png.length < 24 || png.readUInt32BE(0) !== 0x89504e47 || png.readUInt32BE(16) !== 192 || png.readUInt32BE(20) !== 192) return fallback
    const image = nativeImage.createFromBuffer(png)
    return image.isEmpty() ? fallback : image
  } catch {
    return fallback
  }
}
