import { BODY_RADIUS, BotEngine, EXPRESSIONS, HALF_VIEWBOX, SHAPES } from '@meowsora/bloub'
import { COLORS } from '../../../core/marks.js'
import { drawings } from '../../design/drawings.ts'
import type { Appearance, Mark } from '../contract'
import { ahead, fits } from './values.ts'
import { eyeInk, shade, silhouette } from './material.ts'

const size = 192
const cache = new Map<string, Promise<string | undefined>>()

const read = (blob: Blob) => new Promise<string | undefined>(resolve => {
  const reader = new FileReader()
  reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : undefined)
  reader.readAsDataURL(blob)
})

/** A side thread: the same icon on the same tile as in the app. */
async function drawMark({ icon, color }: Mark) {
  const canvas = new OffscreenCanvas(size, size)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const tone = COLORS[color as keyof typeof COLORS] ?? COLORS.slate
  ctx.fillStyle = tone
  ctx.beginPath()
  ctx.roundRect(8, 8, size - 16, size - 16, 52)
  ctx.fill()
  ctx.translate(size * 0.23, size * 0.23)
  ctx.scale(size * 0.54 / 24, size * 0.54 / 24)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.stroke(new Path2D(drawings[icon] ?? drawings.chat))
  return read(await canvas.convertToBlob())
}

async function draw({ shape, color, expression }: Appearance) {
  const body = SHAPES.find(one => one.id === shape)
  const eyes = EXPRESSIONS.find(one => one.id === expression)
  if (!body || !eyes || !/^#[0-9a-f]{6}$/i.test(color)) return
  const canvas = new OffscreenCanvas(size, size)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const bot = new BotEngine(BODY_RADIUS, 'idle', body.radii, eyes)
  bot.setLook({ ...ahead, blink: 0 }, 0, 0)
  const frame = bot.sample(1)
  const { x, y, scale } = fits.get(body.id)!
  const unit = size * scale / (2 * HALF_VIEWBOX)
  ctx.translate(size * (0.5 + x), size * (0.5 + y))
  ctx.scale(unit, unit)
  const path = new Path2D(silhouette(frame.bodyPath))
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#ffffffdf'
  ctx.lineWidth = 9
  ctx.stroke(path)
  ctx.strokeStyle = shade
  ctx.lineWidth = 4
  ctx.stroke(path)
  ctx.fillStyle = color
  ctx.fill(path)
  const tint = ctx.createLinearGradient(0, -BODY_RADIUS, 0, BODY_RADIUS)
  tint.addColorStop(0, '#ffffff70')
  tint.addColorStop(0.55, '#ffffff00')
  tint.addColorStop(1, shade + '38')
  ctx.fillStyle = tint
  ctx.fill(path)
  ctx.fillStyle = eyeInk
  for (const eye of frame.eyes) {
    ctx.save()
    ctx.transform(...eye.coefficients)
    ctx.globalAlpha = eye.alpha
    ctx.fill(new Path2D(eye.d))
    ctx.restore()
  }
  return read(await canvas.convertToBlob())
}

export default async function notificationIcon(face?: Appearance | Mark) {
  if (!face || typeof OffscreenCanvas === 'undefined') return
  const key = JSON.stringify('icon' in face ? [face.icon, face.color] : [face.shape, face.color, face.expression])
  if (cache.has(key)) return cache.get(key)
  if (cache.size >= 32) cache.delete(cache.keys().next().value!)
  const icon = Promise.race([
    ('icon' in face ? drawMark(face) : draw(face)).catch(() => undefined),
    new Promise<undefined>(resolve => setTimeout(resolve, 150)),
  ])
  cache.set(key, icon)
  const result = await icon
  if (!result && cache.get(key) === icon) cache.delete(key)
  return result
}
