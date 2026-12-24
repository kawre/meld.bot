import { useEffect, useEffectEvent, useState } from 'react'
import { t } from '../i18n/index.ts'
import { type Connection, downloadProgram, enterSignInCode, signInState, startSignIn } from './api.ts'

/** A task with a button: whether it runs and why it did not work. */
export function useTask() {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  async function run(job: () => Promise<unknown>) {
    setBusy(true)
    setProblem('')
    try {
      await job()
    } catch (reason) {
      setProblem((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, problem, setProblem, run }
}

/** On the container server programs are downloaded only on request, and only the picked ones. */
export function useDownload(provider: string, onDone: () => void, to?: Connection) {
  const { busy, problem, run } = useTask()
  return {
    busy,
    problem,
    start: () => run(async () => {
      await downloadProgram(provider, to)
      onDone()
    }),
  }
}

/** Signing in on the server: the provider's page opens on this device, and the code is copied one way or the other. */
export function useSignIn(provider: string, onDone: () => void, to?: Connection) {
  const [page, setPage] = useState<{ url: string; code: string | null } | null>(null)
  const [code, setCode] = useState('')
  const { busy, problem, setProblem, run } = useTask()
  const look = useEffectEvent(async () => {
    const state = await signInState(provider, to).then((found) => found.state, () => 'waiting')
    if (state === 'done') return onDone()
    if (state === 'waiting' || busy) return
    setPage(null)
    setCode('')
    setProblem((before) => before || t('Signing in failed. Start again.'))
  })
  useEffect(() => {
    if (!page) return
    const timer = setInterval(() => void look(), 2000)
    return () => clearInterval(timer)
  }, [page])
  return {
    page,
    code,
    setCode,
    busy,
    problem,
    start: () => run(async () => setPage(await startSignIn(provider, to))),
    enter: () => run(() => enterSignInCode(provider, code, to)),
  }
}
