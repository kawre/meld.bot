import { inputOf } from './flow-run.js'

const SHORT = 600
const LONG = 12_000
const LINES = 1500

const cut = (text, limit) => (text.length > limit ? `${text.slice(0, limit)}\n[Shortened here: ${text.length} characters.]` : text)
const tail = (text, limit) => (text.length > limit ? `[Only the end.]\n${text.slice(-limit)}` : text)
const secondsOf = ({ startedAt, endedAt }) => (startedAt && endedAt ? { seconds: Math.round((endedAt - startedAt) / 100) / 10 } : {})

/** @param {import('../src/types.ts').FlowRun} run @param {import('../src/types.ts').Workflow} workflow */
export function traceOf(run, workflow) {
  const ids = [...new Set([...workflow.steps.map(({ id }) => id), ...Object.keys(run.steps)])].filter((id) => run.steps[id])
  return {
    run: run.id,
    state: run.state,
    startedBy: run.by ?? 'user',
    startedAt: new Date(run.startedAt).toISOString(),
    ...secondsOf(run),
    ...(run.input && { input: cut(run.input, SHORT) }),
    ...(run.rev !== undefined && run.rev !== workflow.rev && { note: 'The workflow has changed since this run.' }),
    steps: ids.map((id) => {
      const { state, text, answer, error, note, log, tries, crashes, ...times } = run.steps[id]
      return {
        step: id,
        state,
        ...secondsOf(times),
        ...(tries && { tries }),
        ...(crashes && { restarts: crashes }),
        ...(error && { error }),
        ...(answer && { answer }),
        ...(text && { characters: text.length, result: cut(text, SHORT) }),
        ...(note && { note }),
        ...(log && { log: tail(log, state === 'failed' ? LINES : SHORT) }),
      }
    }),
  }
}

export function traceStep(run, workflow, id) {
  const { text, startedAt, endedAt, parts, all, ...rest } = run.steps[id]
  const step = workflow.steps.find((one) => one.id === id)
  const got = step && inputOf(workflow, run, step)
  return {
    run: run.id,
    step: id,
    ...rest,
    ...secondsOf({ startedAt, endedAt }),
    ...(got && { got: cut(typeof got === 'string' ? got : JSON.stringify(got, null, 1), LONG) }),
    ...(text !== undefined && { result: cut(text, LONG) }),
  }
}
