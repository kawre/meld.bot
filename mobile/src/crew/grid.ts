export const TILE = { least: 96, most: 126, pair: 116, gap: 5, side: 8, above: 4, below: 12 }

export type Grid = { columns: number; cell: number; left: number }

export function gridOf(count: number, width: number, scale = 1): Grid {
  const room = width - 2 * TILE.side
  const fit = Math.max(1, Math.floor((room + TILE.gap) / (TILE.least * scale + TILE.gap)))
  const columns = Math.max(1, Math.min(count, fit))
  const most = (count === 2 ? TILE.pair : TILE.most) * scale
  const cell = Math.floor(Math.min(most, (room - TILE.gap * (columns - 1)) / columns))
  return { columns, cell, left: (width - columns * cell - TILE.gap * (columns - 1)) / 2 }
}

export const cellAt = ({ columns, cell, left }: Grid, at: number, tile: number) => ({
  x: left + (at % columns) * (cell + TILE.gap) + cell / 2,
  y: TILE.above + Math.floor(at / columns) * (tile + TILE.gap),
})

export function gridHeight(count: number, { columns }: Grid, tile: number) {
  const rows = Math.ceil(count / columns)
  return TILE.above + rows * (tile + TILE.gap) - TILE.gap + TILE.below
}
