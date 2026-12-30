export const faces = {
  meldbot: { style: 'plush', shape: 'ghost', color: '#B49AFF', expression: 'curious' },
  editor: { style: 'jelly', shape: 'hexagon', color: '#73B7FF', expression: 'attentive' },
}

export function noticeFace(agent, look) {
  if (agent === 'meldbot' && look) return { ...faces.meldbot, style: look.style, shape: look.shape, color: look.color }
  if (Object.hasOwn(faces, agent)) return faces[agent]
}
