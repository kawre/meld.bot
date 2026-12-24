import { useEffect, useRef, useState } from 'react'
import { playOf, type Play } from '../../lib/flow/typing'
import { USER } from '../../lib/flow/show'
import type { FlowEdit, Workflow } from '../../types'

type State = { files: Record<string, string>; seen: number; edits?: FlowEdit[]; queue: Play[] }

/** The code as it is on the screen: what an agent writes is typed there, one change after another. */
export function useCode(workflow: Workflow, edits: FlowEdit[] | undefined, still: boolean) {
  const [state, setState] = useState<State>(() => ({ files: workflow.files, seen: edits?.at(-1)?.rev ?? workflow.rev, edits, queue: [] }))
  if (state.edits !== edits || (state.queue.length === 0 && state.files !== workflow.files)) {
    const fresh = (edits ?? []).filter(({ rev }) => rev > state.seen)
    const files = { ...state.files }
    const queue = [...state.queue]
    const complete = fresh.length > 0 && fresh[0].rev === state.seen + 1
    for (const { op, by } of fresh) {
      if (op.op !== 'write') continue
      const play = by !== USER && complete && !still && !document.hidden ? playOf(op.path, files[op.path] ?? '', op.text ?? '', queue.length > 2 ? 0.4 : 1) : null
      if (play) queue.push(play)
      if (op.text === null) delete files[op.path]
      else files[op.path] = op.text
    }
    setState({ files: workflow.files, seen: Math.max(state.seen, fresh.at(-1)?.rev ?? workflow.rev), edits, queue })
  }
  const play = state.queue[0]
  const [time, setTime] = useState(0)
  const begun = useRef(0)
  useEffect(() => {
    if (!play) return
    begun.current = performance.now()
    let frame = 0
    const next = () => {
      setTime(0)
      setState((now) => (now.queue[0] === play ? { ...now, queue: now.queue.slice(1) } : now))
    }
    const tick = () => {
      const now = performance.now() - begun.current
      if (document.hidden) return setState((all) => ({ ...all, queue: [] }))
      if (now >= play.time + 260) return next()
      setTime(now)
      frame = requestAnimationFrame(tick)
    }
    tick()
    const hide = () => document.hidden && setState((all) => ({ ...all, queue: [] }))
    document.addEventListener('visibilitychange', hide)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [play])
  return { play, time }
}
