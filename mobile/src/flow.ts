import type { FlowRun } from '../../src/types.ts'

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
export const kinds = { start: 'Start', agent: 'Task', script: 'Script', ask: 'Question to you', check: 'Check', end: 'Result' } as const
export const states = { working: 'Working', asking: 'Waits for you', done: 'Done', failed: 'Did not work', stopped: 'Stopped', waiting: 'Waiting', skipped: 'Skipped' } as const
export const waiting = (run: FlowRun) => run.state === 'working' && Object.values(run.steps).some(s => s.state === 'asking')
export const inLine = (run: FlowRun) => run.state === 'working' && !Object.values(run.steps).some(s => s.state === 'working' || s.state === 'asking')
