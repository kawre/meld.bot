export const faces = {
  meldbot: { shape: 'ghost', color: '#B49AFF', expression: 'curious' },
  byte: { shape: 'squircle', color: '#58DFBD', expression: 'attentive' },
  luna: { shape: 'cloud', color: '#FF92B6', expression: 'happy' },
  atlas: { shape: 'triangle', color: '#FFB444', expression: 'proud' },
  editor: { shape: 'hexagon', color: '#73B7FF', expression: 'attentive' },
}

export function noticeFace(agent, custom) {
  if (custom) return { shape: custom.shape, color: custom.color, expression: 'curious' }
  if (Object.hasOwn(faces, agent)) return faces[agent]
}
