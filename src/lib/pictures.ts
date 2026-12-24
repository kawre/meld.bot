/** The size to draw a picture in: as large as fits, never enlarged, and never too thin to tap. */
export function fit({ width = 4, height = 3 }: { width?: number; height?: number }, room: { width: number; height: number }) {
  const scale = Math.min(1, room.width / width, room.height / height)
  return { width: Math.max(44, Math.round(width * scale)), height: Math.max(44, Math.round(height * scale)) }
}

/** The site a picture comes from, for the user who decides whether to load it. */
export const siteOf = (url = '') => /^https:\/\/([^/?#]+)/.exec(url)?.[1] ?? ''
