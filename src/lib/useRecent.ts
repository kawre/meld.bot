import { useState } from 'react'
import type { Goal } from './pending'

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

type WindowState = { first?: string; last?: string; goal?: Goal; fresh?: string }

export function useThreadWindow(rows: Row[], goal?: Goal, fresh?: string) {
  const [view, setView] = useState<WindowState>({})
  const index = (id?: string) => id ? rows.findIndex((row) => row.id === id) : -1
  const latest = Math.max(0, rows.length - PAGE)
  const jump = goal !== view.goal ? index(goal?.id) : -1
  const unread = fresh !== view.fresh && !view.last ? index(fresh) : -1
  const first = index(view.first)
  const last = index(view.last)
  let start = first < 0 ? latest : first
  let end = view.last ? Math.min(rows.length, start + PAGE * 2, last < start ? start + PAGE : last + 1) : rows.length
  if (jump >= start && jump < end) {
    start = Math.max(0, Math.min(start, jump - PAGE / 2))
  } else if (jump >= 0 || (unread >= 0 && unread < start)) {
    start = Math.max(0, Math.min(latest, (jump >= 0 ? jump : unread) - PAGE / 2))
    end = Math.min(rows.length, start + PAGE)
  }
  const select = (from: number, to: number) => ({
    first: rows[from]?.id, last: to < rows.length ? rows[to - 1]?.id : undefined, goal, fresh,
  })
  const current = select(start, end)
  if (current.first !== view.first || current.last !== view.last || goal !== view.goal || fresh !== view.fresh) setView(current)
  return {
    start, end,
    showOlder: () => setView(select(Math.max(0, start - PAGE), Math.min(end, start + PAGE))),
    showNewer: () => setView(select(Math.max(start, end - PAGE), Math.min(rows.length, end + PAGE))),
    showLatest: () => setView(select(latest, rows.length)),
  }
}
