import { characterSkin, type Layer } from './index'
import { eyeInk, gradients, shade, silhouette } from './material'

const jellyLayer: Layer = ({ frame, ink, uid }) => {
  const { bodyPath, bodyAlpha, eyes } = frame()
  const d = silhouette(bodyPath)
  return (
    <g opacity={bodyAlpha} strokeLinejoin="round">
      <defs>
        {gradients.map(({ name, stops }) => (
          <linearGradient key={name} id={`${name}-${uid}`} x1="25%" y1="0%" x2="75%" y2="100%">
            {stops.map(([offset, color, opacity]) => (
              <stop key={offset} offset={`${offset}%`} stopColor={color} stopOpacity={opacity} />
            ))}
          </linearGradient>
        ))}
        <clipPath id={`cut-${uid}`}><path d={d} /></clipPath>
      </defs>
      <path d={d} fill={ink()} fillOpacity=".85" stroke={shade} strokeOpacity=".25" strokeWidth="5" />
      <path d={d} fill={`url(#tint-${uid})`} stroke={`url(#rim-${uid})`} strokeWidth="3" />
      <g clipPath={`url(#cut-${uid})`}>
        <path d={d} fill="none" stroke={ink()} strokeWidth="21" opacity=".58" />
        <path d={d} fill="none" transform="translate(-2 -2) scale(.93 .91)" stroke={`url(#light-${uid})`} strokeWidth="6" />
        <path d={d} fill="none" transform="translate(2 2) scale(.97)" stroke={`url(#rim-${uid})`} strokeWidth="2" opacity=".72" />
      </g>
      {eyes.map(({ side, matrix, alpha, d }) => (
        <path key={side} d={d} transform={matrix} opacity={alpha} fill={eyeInk} />
      ))}
    </g>
  )
}

export const jelly = characterSkin(jellyLayer)
