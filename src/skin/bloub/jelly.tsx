import { characterSkin, type Layer } from './index'
import { eyeInk, glaze, rim } from './material'

const jellyLayer: Layer = ({ frame, ink, uid }) => {
  const { bodyPath, bodyAlpha, eyes } = frame()
  const gradient = `glaze-${uid}`
  const edge = `rim-${uid}`
  return (
    <g opacity={bodyAlpha}>
      <defs>
        <radialGradient id={gradient} cx="50%" cy="50%" r="57%" fx="52%" fy="75%">
          {glaze.map(({ offset, color, opacity }) => (
            <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
          ))}
        </radialGradient>
        <linearGradient id={edge} x1="20%" y1="0%" x2="80%" y2="100%">
          {rim.map(({ offset, color, opacity }) => (
            <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
          ))}
        </linearGradient>
      </defs>
      <g strokeLinejoin="round">
        <path d={bodyPath} fill={ink()} fillOpacity=".84" stroke={eyeInk} strokeOpacity=".24" strokeWidth="6" />
        <path d={bodyPath} fill={`url(#${gradient})`} stroke={`url(#${edge})`} strokeWidth="3.5" />
        <path d={bodyPath} fill="none" transform="scale(.915)" stroke={`url(#${edge})`} strokeWidth="12" opacity=".34" />
      </g>
      {eyes.map(({ side, matrix, alpha, d }) => (
        <path key={side} d={d} transform={matrix} opacity={alpha} fill={eyeInk} />
      ))}
    </g>
  )
}

export const jelly = characterSkin(jellyLayer)
