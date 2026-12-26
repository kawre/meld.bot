import { useState } from 'react'

export const PAGE = 40

type Row = { id: string }

export function startOf(rows: Row[], first?: string, wanted: (string | undefined)[] = []) {
  const placeOf = (id?: string) => (id ? rows.findIndex((row) => row.id === id) : -1)
  const at = placeOf(first)
  const needed = wanted.map(placeOf).filter((place) => place >= 0).map((place) => place - PAGE / 2)
  return Math.max(0, Math.min(at < 0 ? rows.length - PAGE : at, ...needed))
}

export function useRecent(rows: Row[], ...wanted: (string | undefined)[]) {
  const [first, setFirst] = useState<string>()
  const start = startOf(rows, first, wanted)
  const now = rows[start]?.id
  if (now !== first) setFirst(now)
  return { start, showOlder: () => setFirst(rows[Math.max(0, start - PAGE)]?.id) }
}
