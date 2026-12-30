import type { Layer } from './index'
import { eyeInk } from './material'
import { FUR_SIDE, shapes } from './values'

const files = import.meta.glob<string>('./plush/*.webp', { eager: true, import: 'default', query: '?url' })
const seat = { x: -FUR_SIDE / 2, y: -FUR_SIDE / 2, width: FUR_SIDE, height: FUR_SIDE }

const plushLayer = (shape: string): Layer => ({ frame, ink, uid }) => {
  const { bodyPath, bodyAlpha, eyes } = frame()
  return (
    <g opacity={bodyAlpha}>
      <mask id={`fur-${uid}`} maskUnits="userSpaceOnUse" {...seat}>
        <image href={files[`./plush/${shape}-body.webp`]} {...seat} />
      </mask>
      <path d={bodyPath} fill={ink()} transform="scale(.94)" />
      <rect {...seat} fill={ink()} mask={`url(#fur-${uid})`} />
      <image href={files[`./plush/${shape}-shade.webp`]} {...seat} />
      {eyes.map(({ side, matrix, alpha, d }) => (
        <path key={side} d={d} transform={matrix} opacity={alpha} fill={eyeInk} />
      ))}
    </g>
  )
}

export const plushLayers = new Map(shapes.map((shape) => [shape, plushLayer(shape)]))
