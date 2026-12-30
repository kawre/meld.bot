import { useState } from 'react'
import { faces } from '../../core/appearance.js'
import type { BotLook } from '../types'
import { LEAD } from './agents'
import { type Connection, saveAgents } from './api'

export function useBotLook(saved: BotLook) {
  const [draft, setDraft] = useState<BotLook>()
  const look = draft ?? saved
  const change = (part: Partial<Pick<BotLook, 'style' | 'shape' | 'color'>>) => {
    const next = { ...look, ...part }
    setDraft(next.style === saved.style && next.shape === saved.shape && next.color === saved.color ? undefined : next)
  }
  return {
    look: { ...faces.meldbot, ...look },
    changed: Boolean(draft),
    change,
    reset() {
      const { style, shape, color } = faces.meldbot
      change({ ...(saved.style && { style }), shape, color })
    },
    async save(to?: Connection) {
      const status = await saveAgents({ [LEAD]: { appearance: look } }, to)
      const saved = status.appearance
      setDraft((current) => current && current !== draft && saved ? { ...current, rev: saved.rev } : undefined)
      return status
    },
  }
}
