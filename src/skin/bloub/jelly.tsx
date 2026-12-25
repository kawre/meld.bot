import { characterSkin, type Layer } from './index'
import { eyeInk, glaze, shine } from './material'

const jellyLayer: Layer = ({ frame, ink, uid }) => {
  const { bodyPath, bodyAlpha, eyes } = frame()
  const gradient = `glaze-${uid}`
  const clip = `body-${uid}`
  return (
    <g opacity={bodyAlpha}>
      <defs>
        <radialGradient id={gradient} cx="50%" cy="50%" r="56%" fx="34%" fy="17%">
          {glaze.map(({ offset, color, opacity }) => (
            <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
          ))}
        </radialGradient>
        <clipPath id={clip}><path d={bodyPath} /></clipPath>
      </defs>
      <path d={bodyPath} fill={ink()} stroke={eyeInk} strokeWidth="6" strokeLinejoin="round" />
      <path d={bodyPath} fill={`url(#${gradient})`} />
      <g clipPath={`url(#${clip})`}>
        <path d={shine} stroke="white" strokeWidth="10" strokeLinecap="round" opacity=".8" fill="none" />
        <circle cx="-51" cy="-19" r="5" fill="white" opacity=".65" />
      </g>
      {eyes.map(({ side, matrix, alpha, d }) => (
        <path key={side} d={d} transform={matrix} opacity={alpha} fill={eyeInk} />
      ))}
    </g>
  )
}

export const jelly = characterSkin(jellyLayer)
