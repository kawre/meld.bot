export const faces = {
  meldbot: { shape: 'ghost', color: '#B49AFF', expression: 'curious' },
  editor: { shape: 'hexagon', color: '#73B7FF', expression: 'attentive' },
}

export function noticeFace(agent) {
  if (Object.hasOwn(faces, agent)) return faces[agent]
}
