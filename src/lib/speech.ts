import { useEffect, useRef, useSyncExternalStore } from 'react'
import { t } from '../i18n/index.ts'
import type { Message } from '../types.ts'

export type Sound = { data: string; type: string }
/** What the device plays with. A promise ends with the sound, or as soon as the signal stops it. */
export type Player = {
  /** Runs inside the tap, because a browser refuses sound that starts later on its own. */
  unlock?(): void
  play(sound: Sound, signal: AbortSignal, onStart: () => void): Promise<void>
  say(text: string, signal: AbortSignal, onStart: () => void): Promise<void>
}
export type Reading = { id: string; state: 'loading' | 'playing' } | { id: string; state: 'failed'; problem: string }

const FENCE = /^ {0,3}(`{3,}|~{3,})[^\n]*\n([\s\S]*?)(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gm
const ADDRESS = /(?:https?:\/\/|www\.)[^\s<>()[\]]+/gi
const ENDED = /[.!?:;,…]["')\]]*$/

const siteOf = (address: string) => address.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0]
const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim()).filter(Boolean).join(', ')

/** A message as it should sound: without Markdown, code blocks, addresses and emoji. */
export function speakable(markdown: string) {
  const text = markdown.replace(/\r\n?/g, '\n')
  const prose = text.replace(FENCE, '\n')
  const lines = (prose.trim() ? prose : text.replace(FENCE, '$2')).split('\n').map((raw) => {
    let line = raw.replace(/^\s*(?:>\s?)+/, '')
    if (/^\s*(?:[-*_]\s*){3,}$/.test(line) || /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(line) || /^\s*=+\s*$/.test(line)) return ''
    const block = /^\s*(?:#{1,6}\s+|[-*+]\s+|\d{1,9}[.)]\s+)|^\s*\|/.test(line)
    if (/^\s*\|/.test(line)) line = cellsOf(line)
    line = line
      .replace(/^\s*#{1,6}\s+(.*?)(?:\s+#+)?\s*$/, '$1')
      .replace(/^\s*[-*+]\s+(?:\[[ xX]\]\s+)?/, '')
      .replace(/<((?:https?:\/\/|mailto:)[^\s>]+)>/gi, '$1')
      .replace(/!?\[((?:[^[\]]|\[[^[\]]*\])*)\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+(?:"[^"]*"|'[^']*'))?\)/g, '$1')
      .replace(/!?\[([^[\]]+)\]\[[^[\]]*\]/g, '$1')
      .replace(/\[\^[^\]]+\]:?/g, '')
      .replace(ADDRESS, (address) => siteOf(address) + (/[.,!?;:]+$/.exec(address)?.[0] ?? ''))
      .replace(/<\/?[a-z][^<>]*>/gi, ' ')
      .replace(/`+([^`]*)`+/g, '$1')
      .replace(/(?<!\\)(\*{1,3})(?=\S)(.*?[^\s\\])\1/g, '$2')
      .replace(/(?<![\p{L}\p{N}_])(_{1,3})(?=\S)(.*?\S)\1(?![\p{L}\p{N}_])/gu, '$2')
      .replace(/~~(?=\S)(.*?\S)~~/g, '$1')
      .replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, '$1')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{20E3}\u{200D}]/gu, '')
      .replace(/\s+/g, ' ')
      .replace(/ ([.,!?;:])/g, '$1')
      .trim()
    return block && line && !ENDED.test(line) ? `${line}.` : line
  })
  return lines.filter((line) => /[\p{L}\p{N}]/u.test(line)).join('\n')
}

/** Pieces that sound whole on their own, so that the first one is ready soon and a long reply fits the service. */
export function passages(text: string, limit = 400) {
  const parts: string[] = []
  let last = ''
  const add = (piece: string, glue: string) => {
    if (last && last.length + glue.length + piece.length <= limit) last += glue + piece
    else {
      if (last) parts.push(last)
      last = piece
    }
  }
  for (const line of text.split('\n')) {
    let glue = '\n'
    for (let sentence of line.split(/(?<=[.!?…])\s+/)) {
      while (sentence.length > limit) {
        const space = sentence.lastIndexOf(' ', limit)
        const cut = space > 0 ? space : /[\uD800-\uDBFF]/.test(sentence[limit - 1]) ? limit - 1 : limit
        add(sentence.slice(0, cut), glue)
        sentence = sentence.slice(cut).trimStart()
        glue = ' '
      }
      if (sentence) add(sentence, glue)
      glue = ' '
    }
  }
  if (last) parts.push(last)
  return parts
}

/** Reads one message at a time: starting another one stops the first. */
export function createReader() {
  let current: Reading | null = null
  let running: AbortController | undefined
  const listeners = new Set<() => void>()
  const show = (next: Reading | null) => {
    current = next
    for (const listener of listeners) listener()
  }
  const stop = () => {
    running?.abort()
    running = undefined
    if (current) show(null)
  }

  return {
    read: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    stop,
    /** Without `load`, or when it brings nothing, the device reads with its own voice. */
    async start(id: string, markdown: string, player: Player, load?: (text: string) => Promise<Sound | null>) {
      stop()
      const own = new AbortController()
      const { signal } = own
      running = own
      show({ id, state: 'loading' })
      const status = (state: 'loading' | 'playing') => () => {
        if (!signal.aborted && current?.state !== state) show({ id, state })
      }
      try {
        const parts = passages(speakable(markdown))
        if (!parts.length) throw new Error(t('There is nothing to read aloud in this message.'))
        if (load) player.unlock?.()
        const fetchPart = (index: number) => {
          const sound = load && index < parts.length ? load(parts[index]) : undefined
          sound?.catch(() => {})
          return sound
        }
        let next = fetchPart(0)
        for (let index = 0; index < parts.length && !signal.aborted; index++) {
          const sound = next && await next
          if (signal.aborted) return
          if (sound) {
            next = fetchPart(index + 1)
            await player.play(sound, signal, status('playing'))
            const waiting = setTimeout(status('loading'), 300)
            await next?.catch(() => {})
            clearTimeout(waiting)
          } else {
            load = undefined
            next = undefined
            await player.say(parts[index], signal, status('playing'))
          }
        }
        if (!signal.aborted) stop()
      } catch (error) {
        if (signal.aborted) return
        own.abort()
        running = undefined
        show({ id, state: 'failed', problem: (error as Error).message })
      }
    },
  }
}

export const reader = createReader()
/** Changes only with its own message, so the other bubbles are not redrawn. */
export function useReadingOf(id: string) {
  const read = () => {
    const now = reader.read()
    return now?.id === id ? now : null
  }
  return useSyncExternalStore(reader.subscribe, read, read)
}
/** Leaving a chat takes away the button that stops its message, so the sound stops too. */
export function useStopReading(messages: Message[]) {
  const shown = useRef(messages)
  useEffect(() => {
    shown.current = messages
  })
  useEffect(() => () => {
    const id = reader.read()?.id
    if (shown.current.some((message) => message.id === id)) reader.stop()
  }, [])
}
