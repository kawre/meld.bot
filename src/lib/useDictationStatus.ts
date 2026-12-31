import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { t } from '../i18n/index.ts'
import { dictationControl, nextBar, WAVE } from './dictation.ts'
import { reader } from './speech.ts'

type State = 'idle' | 'starting' | 'listening' | 'working' | 'send'

export function useDictationSession(slot: string | undefined, onSend: () => void) {
  const [state, setState] = useState<State>('idle')
  const [control] = useState(dictationControl)
  const origin = useRef(slot)
  useLayoutEffect(() => {
    if (state !== 'send') return
    setState('idle')
    if (origin.current === slot) onSend()
  }, [state, slot, onSend])

  return {
    listening: state === 'listening',
    working: state === 'working',
    holding: state !== 'idle' && state !== 'send',
    start() {
      reader.stop()
      origin.current = slot
      setState('starting')
    },
    listen(stop: () => void) {
      control.listen(() => {
        setState('working')
        stop()
      })
      setState('listening')
    },
    stop: control.stop,
    complete: (recognized: boolean) => setState(control.complete(recognized) ? 'send' : 'idle'),
  }
}

export function useWaveform(level: RefObject<number | null>, count: number) {
  const [bars, setBars] = useState<number[] | null>(null)
  useEffect(() => {
    const timer = setInterval(() => {
      const next = level.current
      if (next === null) return setBars(null)
      level.current = 0
      setBars((previous) => {
        const bars = previous ?? Array<number>(count).fill(0)
        return [...bars.slice(1), nextBar(bars, next)]
      })
    }, WAVE.step)
    return () => clearInterval(timer)
  }, [level, count])
  return bars
}

export function useDictationStatus({ listening, working, holding }: { listening: boolean; working: boolean; holding: boolean }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!listening) return
    const start = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => {
      clearInterval(timer)
      setSeconds(0)
    }
  }, [listening])
  return {
    message: listening ? t('Listening…') : working ? t('Turning speech into text…') : holding ? t('One moment…') : '',
    elapsed: listening ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '',
  }
}
