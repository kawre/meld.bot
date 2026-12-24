import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { applyOps, GRID, place, SIZE, tidy } from '../../../core/flow.js'
import { fromServer, t } from '../../i18n'
import { type AgentId, agentOf, LEAD, useAgents } from '../../lib/agents'
import { type Act, ease, paceFor, perform, type Pose, poseAt } from '../../lib/flow/cursor'
import { boundsOf, freeWay, into, linkId, middleOf, outOf, type Point, stepAt } from '../../lib/flow/geometry'
import { noHistory, record, redo, undo } from '../../lib/flow/history'
import { arrive, begin, grab, own, played, settle, upcoming, USER } from '../../lib/flow/show'
import { beside, between, fit, look, moveBy, pinch, sees, type Size, toBoard, toScreen, type View, wheel, zoomAt } from '../../lib/flow/view'
import type { Mirror } from '../../lib/mirror'
import type { FlowEdit, FlowLink, FlowOp, FlowRun, FlowStep, StepKind, Workflow } from '../../types'
import { Button } from '../../ui/Button'
import { Round } from '../../ui/Round'
import { Row } from '../../ui/Row'
import { useDismiss } from '../../lib/useDismiss'
import { useReducedMotion } from '../Agents'
import { Cursor } from './Cursor'
import { CutLink, Link, progressOf } from './Links'
import { kinds, Step } from './Step'
import { StepPanel } from './StepPanel'

const PORTS = { start: ['on'], agent: ['on'], script: ['on'], ask: ['on'], check: ['yes', 'no'], end: [] } satisfies Record<StepKind, ('yes' | 'no' | 'on')[]>
/** The pointer has to go this far before a press becomes a drag. */
const SLACK = 4
const REST = 1500
/** The panel of a step with the space around it. */
const PANEL = 312
const newId = () => crypto.randomUUID().slice(0, 8)

type Gesture =
  | { kind: 'pan' }
  | { kind: 'step'; id: string; from: Point; origin: Point }
  | { kind: 'pull'; id: string; when?: 'yes' | 'no' }
type Pull = { id: string; when?: 'yes' | 'no'; to: Point; target?: string }

type Props = {
  mirror: Mirror
  workflow: Workflow
  edits?: FlowEdit[]
  /** The run shown on the board. */
  run?: FlowRun
  problems: Map<string, string[]>
  narrow: boolean
  /** Who works beside the board, and whether it is answering now. */
  agent: AgentId
  working: boolean
  /** Changes with every message of the user, so that one reply is undone in one go. */
  reply: string
  selected: string | null
  onSelect(id: string | null): void
  onNotice(text: string): void
  /** Shows while the board has nothing but the start. */
  invitation: ReactNode
}

/** The board: steps to drag, links between them, and the agents' cursor that plays what they change. */
export function Board({ mirror, workflow, edits, run, problems, narrow, agent, working, reply, selected, onSelect, onNotice, invitation }: Props) {
  const agents = useAgents()
  const still = useReducedMotion()
  const area = useRef<HTMLElement>(null)
  const size = useRef<Size>({ width: 800, height: 600 })
  const room = narrow ? { top: 68, right: 16, bottom: 76, left: 16 } : { top: 72, right: 44, bottom: 84, left: 44 }

  // ── What is on the board ──

  const [show, setShow] = useState(() => begin(workflow, edits))
  const [history, setHistory] = useState(noHistory)
  if (show.truth !== workflow || show.edits !== edits) {
    const fresh = edits?.findLast(({ rev, by }) => rev > show.seen && by !== USER)
    if (fresh) setHistory(record(history, show.truth, `${fresh.by} ${reply}`))
    setShow(arrive(show, workflow, edits, still || document.hidden))
  }
  const { board } = show

  /** Steps on their way to a new place after tidying up or undoing. */
  const [slide, setSlide] = useState<Record<string, Point> | null>(null)
  const sliding = useRef(0)
  function slideFrom(before: FlowStep[], after: FlowStep[]) {
    cancelAnimationFrame(sliding.current)
    const moves = after.flatMap((to) => {
      const from = before.find(({ id }) => id === to.id)
      return from && (from.x !== to.x || from.y !== to.y) ? [{ from, to }] : []
    })
    if (still || moves.length === 0) return setSlide(null)
    const begun = performance.now()
    const tick = () => {
      const part = Math.min(1, (performance.now() - begun) / 320)
      setSlide(part === 1 ? null : Object.fromEntries(moves.map(({ from, to }) => [to.id, { x: from.x + (to.x - from.x) * ease(part), y: from.y + (to.y - from.y) * ease(part) }])))
      if (part < 1) sliding.current = requestAnimationFrame(tick)
    }
    tick()
  }

  /** Changes the board; `key` joins changes that are undone together. */
  function change(ops: FlowOp[], key?: string, past = record(history, workflow, key)) {
    if (ops.length === 0) return false
    try {
      applyOps(workflow, ops)
    } catch (error) {
      onNotice(fromServer((error as Error).message))
      return false
    }
    setHistory(past)
    setShow((now) => own(now, ops))
    mirror.editWorkflow(workflow.id, ops).catch((error: Error) => onNotice(fromServer(error.message)))
    return true
  }
  function travel(step: ReturnType<typeof undo>) {
    if (!step) return
    setAct(null)
    setShow(settle)
    slideFrom(board.steps, applyOps(workflow, step.ops).steps)
    change(step.ops, undefined, step.history)
  }
  function clean() {
    const moves = tidy(workflow)
    if (!change(moves)) return
    const after = applyOps(workflow, moves).steps
    slideFrom(board.steps, after)
    glide(look(boundsOf(after), size.current, room, middleOf(after[0]), 0.34))
  }

  // ── The view ──

  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  /** Where the view is or is going. */
  const goal = useRef(view)
  const gliding = useRef(0)
  /** The user has moved the view, so it does not follow the cursor for now. */
  const touched = useRef(false)
  function see(next: View) {
    cancelAnimationFrame(gliding.current)
    goal.current = next
    setView(next)
  }
  function glide(next: View) {
    if (still) return see(next)
    cancelAnimationFrame(gliding.current)
    goal.current = next
    const begun = performance.now()
    const tick = () => {
      const part = Math.min(1, (performance.now() - begun) / 420)
      setView(between(view, next, ease(part)))
      if (part < 1) gliding.current = requestAnimationFrame(tick)
    }
    tick()
  }
  useLayoutEffect(() => {
    const node = area.current!
    const measure = () => {
      if (node.clientWidth > 0) size.current = { width: node.clientWidth, height: node.clientHeight }
    }
    measure()
    see(look(boundsOf(workflow.steps), size.current, room, { x: size.current.width / 1.5 - 60, y: workflow.steps[0].y + SIZE.height / 2 }))
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(gliding.current)
      cancelAnimationFrame(sliding.current)
    }
  }, [])
  // While it runs, the view follows the work, unless the user looks somewhere else.
  const active = run?.state === 'working' ? workflow.steps.find(({ id }) => ['asking', 'working'].includes(run.steps[id]?.state)) : undefined
  const follow = useEffectEvent(() => {
    if (!active || touched.current) return
    const next = look(boundsOf(workflow.steps), size.current, room, middleOf(active))
    if (goal.current.zoom < next.zoom || !sees(goal.current, { x: active.x, y: active.y, ...SIZE }, size.current, room)) glide(next)
  })
  useEffect(() => {
    touched.current = false
  }, [run?.id])
  useEffect(() => follow(), [active?.id])
  const makeRoom = useEffectEvent(() => {
    const step = board.steps.find(({ id }) => id === selected)
    if (!step) return
    const next = beside(goal.current, { ...SIZE, x: step.x, y: step.y }, size.current, room, narrow ? size.current.height * 0.62 : PANEL, narrow)
    if (next !== goal.current) glide(next)
  })
  useEffect(() => makeRoom(), [selected, narrow])
  const zoomBy = (times: number) => {
    touched.current = true
    glide(zoomAt(goal.current, { x: size.current.width / 2, y: size.current.height / 2 }, times))
  }

  // React listens to the wheel passively, and then the page would zoom as well.
  const onWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault()
    touched.current = true
    see(wheel(goal.current, event, local(event)))
  })
  useEffect(() => {
    const node = area.current!
    const listener = (event: WheelEvent) => onWheel(event)
    node.addEventListener('wheel', listener, { passive: false })
    return () => node.removeEventListener('wheel', listener)
  }, [])

  // ── The cursor ──

  const [act, setAct] = useState<Act | null>(null)
  const [pose, setPose] = useState<Pose | null>(null)
  /** Who the cursor belongs to; null when it is away. */
  const [hand, setHand] = useState<{ agent: AgentId; at: Point; gone: boolean } | null>(null)
  const spot = useRef<Point | null>(null)
  /** From the side of the chat. */
  const door = () => toBoard(goal.current, { x: size.current.width + 30, y: size.current.height * 0.62 })

  const perhaps = useEffectEvent(() => {
    const next = upcoming(show)
    if (act || next.length === 0) return
    spot.current ??= door()
    const planned = perform(board, next, spot.current, paceFor(show.queue.length))
    if (!planned) return setShow((now) => played(now, next))
    const bounds = boundsOf(workflow.steps)
    const wanted = look(bounds, size.current, room, planned.end)
    const needed = wanted.zoom === 0.75 ? { x: planned.end.x - 60, y: planned.end.y - 60, ...SIZE } : bounds
    if (!touched.current && !sees(goal.current, needed, size.current, room)) glide(wanted)
    setHand({ agent: next[0].by, at: spot.current, gone: false })
    setAct(planned)
  })
  useEffect(() => perhaps(), [show, act])

  useEffect(() => {
    if (!act) return
    const begun = performance.now()
    let applied = false
    let frame = 0
    const tick = () => {
      const now = poseAt(act, performance.now() - begun)
      spot.current = now.at
      if (now.applied && !applied) {
        applied = true
        setShow((before) => played(before, act.edits))
      }
      if (now.done) {
        setHand((before) => before && { ...before, at: now.at })
        setPose(null)
        return setAct(null)
      }
      setPose(now)
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(frame)
      setPose(null)
    }
  }, [act])

  // In a window that cannot be seen nothing moves, so everything would wait for the user to come back.
  useEffect(() => {
    const hide = () => {
      if (!document.hidden) return
      setAct(null)
      setShow(settle)
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])

  const playing = act !== null || show.queue.length > 0
  // The cursor comes as soon as the agent starts to answer, waits beside the steps and leaves some time after its work.
  const come = useEffectEvent(() => {
    if (still || hand && !hand.gone) return
    const { x, y, width } = boundsOf(board.steps)
    const at = { x: x + width + 40, y: y + 60 }
    const first = door()
    setHand({ agent, at: first, gone: false })
    spot.current = at
    requestAnimationFrame(() => requestAnimationFrame(() => setHand((now) => now && { ...now, at: spot.current ?? at })))
  })
  /** The agent has just worked, so at the end the user sees all of it. */
  const worked = useRef(false)
  const finish = useEffectEvent(() => {
    const all = boundsOf(workflow.steps)
    if (worked.current && !touched.current && !sees(goal.current, all, size.current, room)) glide(look(all, size.current, room, spot.current ?? middleOf(workflow.steps.at(-1)!), 0.34))
    worked.current = false
    touched.current = false
  })
  useEffect(() => {
    if (playing || working) worked.current = true
    if (playing) return
    if (working) return come()
    finish()
    const leave = setTimeout(() => setHand((now) => now && { ...now, gone: true }), REST)
    const forget = setTimeout(() => {
      spot.current = null
      setHand(null)
    }, REST + 400)
    return () => {
      clearTimeout(leave)
      clearTimeout(forget)
    }
  }, [playing, working])

  // ── The user's hand ──

  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const pressed = useRef<Point>({ x: 0, y: 0 })
  const moved = useRef(false)
  const [drag, setDrag] = useState<(Point & { id: string }) | null>(null)
  const [pull, setPull] = useState<Pull | null>(null)
  const [cut, setCut] = useState<string | null>(null)

  function local({ clientX, clientY }: { clientX: number; clientY: number }): Point {
    const { left, top } = area.current!.getBoundingClientRect()
    return { x: clientX - left, y: clientY - top }
  }
  function release() {
    gesture.current = null
    setDrag(null)
    setPull(null)
  }
  function press(event: PointerEvent, next: Gesture) {
    if (event.button > 1) return
    event.stopPropagation()
    // The ground must not move under the user's hand.
    see(view)
    if (next.kind !== 'pan') touched.current = true
    const point = local(event)
    if (next.kind === 'step') next.from = toBoard(view, point)
    pointers.current.set(event.pointerId, point)
    area.current!.setPointerCapture(event.pointerId)
    if (pointers.current.size > 1) return release()
    pressed.current = point
    moved.current = false
    gesture.current = event.button === 1 ? { kind: 'pan' } : next
    if (next.kind !== 'step') setCut(null)
  }
  function pointerMove(event: PointerEvent) {
    const before = pointers.current.get(event.pointerId)
    if (!before) return
    const point = local(event)
    const old = [...pointers.current.values()]
    pointers.current.set(event.pointerId, point)
    const now = [...pointers.current.values()]
    if (now.length === 2) {
      touched.current = true
      return see(pinch(goal.current, [old[0], old[1]], [now[0], now[1]]))
    }
    const own = gesture.current
    if (!own) return
    if (!moved.current && Math.hypot(point.x - pressed.current.x, point.y - pressed.current.y) < SLACK) return
    const begins = !moved.current
    moved.current = true
    const at = toBoard(goal.current, point)
    if (own.kind === 'pan') {
      touched.current = true
      see(moveBy(goal.current, point.x - before.x, point.y - before.y))
    } else if (own.kind === 'step') {
      if (begins) {
        setShow((now) => grab(now, own.id))
        // The user wins over the cursor.
        if (pose?.carried?.[own.id]) setAct(null)
      }
      setDrag({ id: own.id, x: own.origin.x + at.x - own.from.x, y: own.origin.y + at.y - own.from.y })
    } else {
      const target = stepAt(board.steps, at, 10)
      setPull({ ...own, to: at, target: target && canLink(own, target) ? target.id : undefined })
    }
  }
  function pointerUp(event: PointerEvent) {
    if (!pointers.current.delete(event.pointerId)) return
    const own = gesture.current
    if (event.type === 'pointercancel') return release()
    if (own?.kind === 'pan' && !moved.current) {
      onSelect(null)
      area.current!.focus({ preventScroll: true })
    }
    if (own?.kind === 'step') {
      if (moved.current && drag) change([{ op: 'move', id: own.id, x: drag.x, y: drag.y }])
      else if (!moved.current) onSelect(selected === own.id ? null : own.id)
    }
    if (own?.kind === 'pull' && pull) {
      if (pull.target) connect(own, pull.target)
      else if (!stepAt(board.steps, pull.to, 10)) addStep('agent', own, { x: pull.to.x, y: pull.to.y - SIZE.height / 2 })
    }
    release()
  }

  type From = { id: string; when?: 'yes' | 'no' }
  function linkOps({ id, when }: From, to: string): FlowOp[] {
    const taken = when && workflow.links.find((link) => link.from === id && link.when === when)
    return [...(taken ? [{ op: 'unlink' as const, ...taken }] : []), { op: 'link', link: { from: id, to, ...(when && { when }) } }]
  }
  function canLink(from: From, { id }: FlowStep) {
    try {
      applyOps(workflow, linkOps(from, id))
      return true
    } catch {
      return false
    }
  }
  const connect = (from: From, to: string) => change(linkOps(from, to))

  /** A new step after the chosen one, or where the link was dropped. */
  function addStep(kind: StepKind, from?: From, at?: Point) {
    const before = workflow.steps.find(({ id }) => id === (from?.id ?? selected))
    const way = from ?? (before && freeWay(workflow, before))
    const after = before && way ? [before.id] : undefined
    const step: FlowStep = { id: newId(), kind, title: t(kind === 'agent' ? 'New task' : kind === 'script' ? 'New script' : kinds[kind].name), text: '', ...((kind === 'agent' || kind === 'check') && { agent: LEAD }), ...(at ?? place(workflow, { after })) }
    const ops: FlowOp[] = [{ op: 'add', step }, ...(before && way ? linkOps({ ...way, id: before.id }, step.id) : [])]
    if (!change(ops)) return
    onSelect(step.id)
    const box = { x: step.x, y: step.y, ...SIZE }
    if (!sees(goal.current, box, size.current, room)) glide({ ...goal.current, ...moveTo(box) })
  }
  /** The view that has this place in the middle. */
  const moveTo = ({ x, y }: Point) => ({
    x: size.current.width / 2 - (x + SIZE.width / 2) * goal.current.zoom,
    y: size.current.height / 2 - (y + SIZE.height / 2) * goal.current.zoom,
  })
  function removeStep(id: string) {
    if (!change([{ op: 'remove', id }])) return
    onSelect(null)
    area.current!.focus({ preventScroll: true })
  }

  function stepKey(event: KeyboardEvent, id: string) {
    const step = board.steps.find((one) => one.id === id)!
    const far = GRID * (event.shiftKey ? 5 : 1)
    const by = { ArrowLeft: [-far, 0], ArrowRight: [far, 0], ArrowUp: [0, -far], ArrowDown: [0, far] }[event.key]
    if (by && !event.ctrlKey && !event.metaKey && !event.altKey) {
      setShow((now) => grab(now, id))
      change([{ op: 'move', id, x: step.x + by[0], y: step.y + by[1] }], `nudge ${id}`)
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && step.kind !== 'start') removeStep(id)
    else return
    event.preventDefault()
    event.stopPropagation()
  }
  function boardKey(event: KeyboardEvent) {
    const { key } = event
    if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(key.toLowerCase())) {
      // A field undoes its own typing.
      if ((event.target as Element).matches('input, textarea')) return
      travel(key.toLowerCase() === 'y' || event.shiftKey ? redo(history, workflow) : undo(history, workflow))
      return event.preventDefault()
    }
    if (key === 'Escape' && (selected || cut)) {
      onSelect(null)
      setCut(null)
      return event.stopPropagation()
    }
    if (event.target !== area.current || event.ctrlKey || event.metaKey || event.altKey) return
    const by = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[key]
    const link = cut && workflow.links.find((one) => linkId(one) === cut)
    if (by) {
      touched.current = true
      see(moveBy(goal.current, by[0], by[1]))
    } else if (key === '+' || key === '=') zoomBy(1.25)
    else if (key === '-') zoomBy(0.8)
    else if (key === '0') whole()
    else if ((key === 'Delete' || key === 'Backspace') && link) cutLink(link)
    else return
    event.preventDefault()
  }
  function cutLink({ from, to, when }: FlowLink) {
    setCut(null)
    change([{ op: 'unlink', from, to, ...(when && { when }) }])
  }
  function whole() {
    touched.current = true
    glide(fit(boundsOf(board.steps), size.current, room))
  }

  // Steps are drawn again only when they change, so what they call has to stay the same.
  const live = useRef({ stepKey, press, onSelect })
  useEffect(() => {
    live.current = { stepKey, press, onSelect }
  })
  const steps = useRef(board.steps)
  steps.current = board.steps
  const onDown = useCallback((event: PointerEvent, id: string) => {
    const step = steps.current.find((one) => one.id === id)!
    live.current.press(event, { kind: 'step', id, from: step, origin: step })
  }, [])
  const onPort = useCallback((event: PointerEvent, id: string, when?: 'yes' | 'no') => live.current.press(event, { kind: 'pull', id, when }), [])
  const onOpen = useCallback((id: string) => live.current.onSelect(id), [])
  const onKey = useCallback((event: KeyboardEvent, id: string) => live.current.stepKey(event, id), [])
  const onCut = useCallback((id: string) => {
    live.current.onSelect(null)
    setCut(id)
  }, [])

  // ── The picture ──

  const { carried, fresh, typed, leaving } = pose ?? {}
  const placeOf = (step: FlowStep): Point => (drag?.id === step.id ? drag : carried?.[step.id] ?? slide?.[step.id] ?? step)
  const places = new Map(board.steps.map((step) => [step.id, placeOf(step)]))
  const titles = useMemo(() => new Map(board.steps.map(({ id, title }) => [id, title])), [board.steps])
  const pulling = pull ? { from: outOf(places.get(pull.id) ?? pull.to, pull.when), to: pull.to } : pose?.pull
  const chosen = cut ? board.links.find((link) => linkId(link) === cut) : undefined
  const open = board.steps.find(({ id }) => id === selected)
  const idle = board.steps.length === 1 && !playing && !working && !hand

  return (
    <div className="flow-stage" onKeyDown={boardKey}>
      <section
        ref={area}
        className="flow-board"
        aria-label={t('Board')}
        aria-describedby="board-keys"
        tabIndex={0}
        data-pulling={pull ? '' : undefined}
        data-panning={gesture.current?.kind === 'pan' && moved.current ? '' : undefined}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.zoom * (view.zoom < 0.6 ? 2 : 1)}px ${24 * view.zoom * (view.zoom < 0.6 ? 2 : 1)}px` }}
        onPointerDown={(event) => press(event, { kind: 'pan' })}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
      >
        <div className="flow-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
          <svg className="flow-links" width="1" height="1" aria-hidden="true">
            {board.links.map((link) => {
              const [a, b] = [places.get(link.from), places.get(link.to)]
              if (!a || !b) return null
              const [from, to] = [outOf(a, link.when), into(b)]
              const id = linkId(link)
              return <Link key={id} id={id} fromX={from.x} fromY={from.y} toX={to.x} toY={to.y} progress={progressOf(link, run)} selected={cut === id} onPick={onCut} />
            })}
            {pulling && <Link id="new" fromX={pulling.from.x} fromY={pulling.from.y} toX={pulling.to.x} toY={pulling.to.y} selected />}
          </svg>
          {board.steps.map((step) => {
            const { x, y } = places.get(step.id)!
            const typing = typed?.id === step.id ? typed : undefined
            return (
              <Step
                key={step.id}
                step={step}
                x={x}
                y={y}
                title={typing?.title}
                text={typing?.text}
                run={run?.steps[step.id]}
                problem={playing || working ? undefined : problems.get(step.id)?.[0]}
                selected={selected === step.id}
                held={drag?.id === step.id || Boolean(carried?.[step.id])}
                leaving={leaving === step.id}
                target={pull?.target === step.id}
                next={board.links.filter(({ from }) => from === step.id).map(({ to }) => titles.get(to)).join(', ')}
                ports={PORTS[step.kind]}
                onDown={onDown}
                onPort={onPort}
                onOpen={onOpen}
                onKey={onKey}
              />
            )
          })}
          {fresh && <Step step={fresh} x={fresh.x} y={fresh.y} title="" text="" held next="" ports={PORTS.end} />}
          {chosen && <CutLink link={chosen} from={outOf(places.get(chosen.from)!, chosen.when)} to={into(places.get(chosen.to)!)} zoom={view.zoom} onCut={cutLink} />}
          {hand && <Cursor agent={hand.agent} at={pose?.at ?? hand.at} zoom={view.zoom} down={pose?.down ?? false} busy={pose !== null} gone={hand.gone} />}
        </div>
      </section>

      <p className="sr-only" id="board-keys">{t('Arrows move the board, plus and minus zoom, zero shows everything.')}</p>
      <p className="sr-only" id="step-keys">{t('Enter opens the step, arrows move it, Delete removes it.')}</p>
      <p className="sr-only" role="status">{playing && hand ? t('{name} is changing the board', { name: agentOf(agents, hand.agent).name }) : ''}</p>

      {idle && invitation}
      {open && (
        <StepPanel
          key={`${open.id} ${run?.id ?? ''}`}
          anchor={{ ...toScreen(view, places.get(open.id)!), width: SIZE.width * view.zoom }}
          mirror={mirror}
          workflow={workflow}
          step={workflow.steps.find(({ id }) => id === open.id) ?? open}
          run={run}
          problems={problems.get(open.id) ?? []}
          onChange={change}
          onConnect={(to) => {
            const way = freeWay(workflow, open)
            if (way) connect({ ...way, id: open.id }, to)
          }}
          onRemove={() => removeStep(open.id)}
          onNotice={onNotice}
          onClose={() => {
            onSelect(null)
            area.current!.querySelector<HTMLElement>(`[data-step="${open.id}"] .step-card`)?.focus({ preventScroll: true })
          }}
        />
      )}

      <div className="flow-tools" role="toolbar" aria-label={t('Board tools')}>
        <Round icon="undo" label={t('Undo')} hint={t('Undo (Ctrl+Z)')} disabled={history.past.length === 0} onPress={() => travel(undo(history, workflow))} />
        <Round icon="redo" label={t('Redo')} hint={t('Redo (Ctrl+Y)')} disabled={history.future.length === 0} onPress={() => travel(redo(history, workflow))} />
        <i />
        {!narrow && (
          <>
            <Round icon="less" label={t('Zoom out')} onPress={() => zoomBy(0.8)} />
            <Button kind="quiet" size="tiny" label={`${Math.round(view.zoom * 100)}%`} about={t('Actual size')} onPress={() => zoomBy(1 / goal.current.zoom)} />
            <Round icon="add" label={t('Zoom in')} onPress={() => zoomBy(1.25)} />
          </>
        )}
        <Round icon="fit" label={t('Show everything')} onPress={whole} />
        <i />
        <Round icon="tidy" label={t('Tidy up')} disabled={workflow.steps.length < 2} onPress={clean} />
        <AddStep onAdd={(kind) => addStep(kind)} />
      </div>
    </div>
  )
}

function AddStep({ onAdd }: { onAdd(kind: StepKind): void }) {
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  useDismiss(open, area, () => setOpen(false))
  return (
    <div className="menu-area" ref={area}>
      <Button kind="soft" size="tiny" icon="add" label={t('Step')} about={t('Add a step')} aria-expanded={open} onPress={() => setOpen(!open)} />
      {open && (
        <div className="ui-menu">
          {(['agent', 'script', 'check', 'ask', 'end'] as const).map((kind) => (
            <Row key={kind} size="small" icon={kinds[kind].icon} title={t(kinds[kind].name)} onPress={() => {
              setOpen(false)
              onAdd(kind)
            }} />
          ))}
        </div>
      )}
    </div>
  )
}
