import { useEffect, useState } from 'react'
import type { Update } from '../types.ts'
import { getUpdate } from './api.ts'
import { describeUpdate, onServerUpdate } from './useServerUpdate.ts'

const EVERY = 4 * 60 * 60_000
/** An update in progress can still fail, and then it can be asked for again. */
const SOON = 10 * 60_000

/** Whether there is a newer release to install and nothing is installing it yet. */
export function invitesUpdate(update: Update | null) {
  if (!update) return false
  const { offered, busy } = describeUpdate(update)
  return offered && !busy
}

/** Asks rarely, because this runs as long as the app is open. A failed question waits its turn like any other. */
export function watchUpdate(tell: (update: Update) => void, read = () => getUpdate()) {
  let over = false
  let due = 0
  let timer: ReturnType<typeof setTimeout>

  const plan = (pause: number) => {
    clearTimeout(timer)
    due = Date.now() + pause
    timer = setTimeout(() => {
      due = 0
      check()
    }, pause)
  }
  const hear = (update: Update) => {
    if (over) return
    plan(describeUpdate(update).busy ? SOON : EVERY)
    tell(update)
  }
  function check() {
    if (document.visibilityState !== 'visible' || Date.now() < due) return
    plan(EVERY)
    void read().then(hear, () => {})
  }

  const leave = onServerUpdate(hear)
  document.addEventListener('visibilitychange', check)
  check()
  return () => {
    over = true
    clearTimeout(timer)
    leave()
    document.removeEventListener('visibilitychange', check)
  }
}

/** @param on connected to a server that can update itself; every new connection asks again */
export function useUpdateOffer(on: boolean) {
  const [update, setUpdate] = useState<Update | null>(null)
  useEffect(() => {
    if (!on) return
    const stop = watchUpdate(setUpdate)
    return () => {
      stop()
      setUpdate(null)
    }
  }, [on])
  return on && invitesUpdate(update)
}
