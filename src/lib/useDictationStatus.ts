import { useEffect, useState } from 'react'
import { t } from '../i18n/index.ts'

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
