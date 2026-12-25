export const eyeInk = '#21142f'
export const shade = '#24184e'
const white = '#fff'

export const gradients = [
  { name: 'tint', stops: [[0, white, 0.37], [30, white, 0.09], [62, white, 0], [94, shade, 0.13], [100, shade, 0.21]] },
  { name: 'rim', stops: [[0, white, 0.95], [26, white, 0.36], [46, shade, 0.1], [68, shade, 0.3], [95, white, 0.77]] },
  { name: 'light', stops: [[0, white, 0.94], [12, white, 0.6], [27, white, 0], [78, white, 0], [100, white, 0.67]] },
] as const

export function silhouette(path: string) {
  return path.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, horizontal, vertical) => {
    const x = Number(horizontal)
    const y = Number(vertical)
    const left = x + 0.115 * y + 0.00135 * y * y - 3
    const top = y - 0.075 * x + 0.0009 * x * x - 3
    return `${left.toFixed(2)} ${top.toFixed(2)}`
  })
}
