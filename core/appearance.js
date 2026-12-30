export const faces = {
  meldbot: { shape: 'ghost', color: '#B49AFF', expression: 'curious' },
  editor: { shape: 'hexagon', color: '#73B7FF', expression: 'attentive' },
}

export const defaultLook = ({ shape, color }) => shape === faces.meldbot.shape && color === faces.meldbot.color

export function noticeFace(agent, look) {
  if (agent === 'meldbot' && look) return { ...faces.meldbot, shape: look.shape, color: look.color }
  if (Object.hasOwn(faces, agent)) return faces[agent]
}
