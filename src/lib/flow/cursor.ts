import type { FlowEdit, FlowStep, Workflow } from '../../types.ts'
import { along, type Curve, into, linkCurve, middleOf, outOf, type Point } from './geometry.ts'

// How an agent's cursor does one thing on the board. Times are in milliseconds, places in the board's units.

/** What is seen at one moment. */
export type Pose = {
  at: Point
  /** The button is pressed. */
  down: boolean
  /** The change itself belongs on the board from now on. */
  applied: boolean
  done: boolean
  /** Steps in the hand, where they are now. */
  carried?: Record<string, Point>
  /** A new step on its way to its place. */
  fresh?: FlowStep
  /** A link being pulled. */
  pull?: { from: Point; to: Point }
  /** What has been typed so far. */
  typed?: { id: string; title?: string; text?: string }
  /** The step being removed. */
  leaving?: string
}

type Beat = {
  time: number
  path?: Curve
  down?: boolean
  applied?: boolean
  /** Adds what is special at this moment; `part` goes from 0 to 1. */
  show?(part: number, at: Point): Partial<Pose>
}
export type Act = { beats: Beat[]; time: number; edits: FlowEdit[]; end: Point }

const LETTER = 24
const PRESS = 90

/** Where a step is held: by its picture, so that the title stays visible. */
export const gripOf = ({ x, y }: Point): Point => ({ x: x + 34, y: y + 58 })
const lineOf = ({ x, y }: Point, letters = 0): Point => ({ x: x + 60 + Math.min(132, letters * 7), y: y + 40 })

/** A hand starts and stops gently, and is fastest halfway. */
export const ease = (part: number) => part ** 3 * (10 - 15 * part + 6 * part ** 2)

/** A hand never moves along a ruler: the path bends a little, once to one side and once to the other. */
export function handPath(from: Point, to: Point): Curve {
  const [x, y] = [to.x - from.x, to.y - from.y]
  const side = Math.round((from.x + to.y) / 8) % 2 === 0 ? 1 : -1
  const bend = (0.1 + (Math.abs(Math.round(to.x + from.y)) % 5) / 50) * side
  const off = (part: number, much: number): Point => ({ x: from.x + x * part - y * much, y: from.y + y * part + x * much })
  return [from, off(0.3, bend), off(0.75, bend * 0.7), to]
}

/** The further, the longer, but much less than twice for twice as far. */
export const travelTime = (from: Point, to: Point) => {
  const far = Math.hypot(to.x - from.x, to.y - from.y)
  return far < 2 ? 0 : Math.min(760, 150 + 115 * Math.log2(1 + far / 60))
}

/** The more is waiting, the faster it goes, so the cursor is never far behind. */
export const paceFor = (waiting: number) => Math.max(0.14, Math.min(1, 3.5 / Math.max(1, waiting)))

const cutTo = (text: string, part: number) => {
  const letters = [...text]
  return letters.slice(0, Math.ceil(letters.length * part)).join('')
}

/** The whole movement for one change, or for several moves made together. Null when there is nothing to see. */
export function perform(board: Workflow, edits: FlowEdit[], from: Point, pace = 1): Act | null {
  const [{ op }] = edits
  const find = (id: string) => board.steps.find((step) => step.id === id)
  const beats: Beat[] = []
  let at = from
  const go = (to: Point, rest: Omit<Beat, 'time' | 'path'> = {}, slow = 1) => {
    beats.push({ time: travelTime(at, to) * slow, path: handPath(at, to), ...rest })
    at = to
  }
  const press = (rest: Omit<Beat, 'time' | 'path'> = {}, time = PRESS) => beats.push({ time, down: true, ...rest })
  const type = (id: string, place: Point, text: string, show: (typed: string) => Pose['typed'], most = 26) => {
    const seen = [...text].slice(0, most).length
    const to = lineOf(place, seen)
    beats.push({ time: Math.min(700, seen * LETTER), path: [at, at, to, to], applied: true, show: (part) => ({ typed: show(cutTo(text, part)) }) })
    at = to
  }

  switch (op.op) {
    case 'add': {
      const { step } = op
      const hold = gripOf({ x: 0, y: 0 })
      go(gripOf(step), { down: true, show: (_, hand) => ({ fresh: { ...step, x: hand.x - hold.x, y: hand.y - hold.y } }) })
      press({ applied: true, down: false, show: () => ({ typed: { id: step.id, title: '', text: '' } }) }, 60)
      type(step.id, step, step.title, (title) => ({ id: step.id, title, text: '' }))
      break
    }
    case 'change': {
      const step = find(op.id)
      if (!step) return null
      const { title, text } = op.change
      go(lineOf(step))
      press()
      if (title !== undefined && title !== step.title) type(op.id, step, title, (typed) => ({ id: op.id, title: typed }))
      else if (text && text !== step.text) type(op.id, step, text, (typed) => ({ id: op.id, text: typed }), 60)
      else beats.push({ time: 160, applied: true })
      break
    }
    case 'move': {
      const moves = edits.flatMap(({ op }) => {
        const step = op.op === 'move' && find(op.id)
        return step ? [{ id: op.id, from: step, to: op }] : []
      })
      const first = moves.find(({ from, to }) => from.x !== to.x || from.y !== to.y)
      if (!first) return null
      go(gripOf(first.from))
      press()
      const [a, b] = [gripOf(first.from), gripOf(first.to)]
      const far = [b.x - a.x, b.y - a.y]
      go(b, {
        down: true,
        show: (part, hand) => ({
          // The others go along with the one in the hand.
          carried: Object.fromEntries(moves.map(({ id, from, to }) => [id, id === first.id
            ? { x: from.x + hand.x - a.x, y: from.y + hand.y - a.y }
            : { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }])),
        }),
      }, Math.hypot(...far) < 60 ? 1.2 : 1.35)
      beats.push({ time: 50, applied: true })
      break
    }
    case 'remove': {
      const step = find(op.id)
      if (!step) return null
      go(middleOf(step))
      press({ show: () => ({ leaving: op.id }) }, 220)
      beats.push({ time: 40, applied: true })
      break
    }
    case 'link': {
      const [start, end] = [find(op.link.from), find(op.link.to)]
      if (!start || !end) return null
      const [a, b] = [outOf(start, op.link.when), into(end)]
      go(a)
      press({ show: () => ({ pull: { from: a, to: a } }) })
      go(b, { down: true, show: (_, hand) => ({ pull: { from: a, to: hand } }) }, 1.2)
      beats.push({ time: 60, applied: true })
      break
    }
    case 'unlink': {
      const [start, end] = [find(op.from), find(op.to)]
      if (!start || !end) return null
      go(along(linkCurve(outOf(start, op.when), into(end)), 0.5))
      press({}, 140)
      beats.push({ time: 60, applied: true })
      break
    }
    default:
      return null
  }
  const timed = beats.map((beat) => ({ ...beat, time: beat.time * pace }))
  return { beats: timed, time: timed.reduce((sum, { time }) => sum + time, 0), edits, end: at }
}

/** What is seen this long after the beginning. */
export function poseAt({ beats, time: whole, end }: Act, time: number): Pose {
  let left = time
  let applied = false
  let at = end
  for (const beat of beats) {
    applied ||= beat.applied === true
    at = beat.path?.[0] ?? at
    if (left < beat.time) {
      const part = left / beat.time
      if (beat.path) at = along(beat.path, ease(part))
      return { at, down: beat.down === true, applied, done: false, ...beat.show?.(ease(part), at) }
    }
    left -= beat.time
    at = beat.path?.[3] ?? at
  }
  return { at: end, down: false, applied: true, done: time >= whole }
}
