import { isOpen } from './choice.js'

const PAUSE = 3000
const MAX_TEXT = 200

export function createNotices({ find, nameOf, asks, tell, pause = PAUSE }) {
  const timers = new Map()
  const known = new Set()
  const seen = new Set()

  function later(key, read) {
    clearTimeout(timers.get(key))
    const timer = setTimeout(() => {
      timers.delete(key)
      const notice = read()
      if (notice) tell(notice)
    }, pause)
    timer.unref?.()
    timers.set(key, timer)
  }
  const titleOf = (chat) => (chat?.workflow ? chat.title : nameOf(chat?.agent))

  return {
    reply(id) {
      later(`chat ${id}`, () => {
        const chat = find(id)
        const last = chat?.unread && chat.messages.findLast(({ role, step, text, error, files, choice }) => role === 'assistant' && !step && (text || error || files || choice))
        if (!last) return
        const asked = isOpen(last.choice)
        const text = plain(asked ? last.choice.question : last.text)
        return { kind: asked ? 'question' : last.error ? 'failed' : 'reply', title: titleOf(chat), chat: id, ...(text && { text }) }
      })
    },
    asked() {
      const open = new Set(asks.list.map(({ id }) => id))
      for (const id of known) {
        if (open.has(id)) continue
        known.delete(id)
        seen.delete(id)
      }
      for (const id of open) {
        if (known.has(id)) continue
        known.add(id)
        later(`ask ${id}`, () => {
          const ask = asks.list.find((one) => one.id === id)
          if (!ask || seen.has(id)) return
          return { kind: ask.secret ? 'token' : 'permission', title: titleOf(find(ask.chat)), ...(ask.chat && { chat: ask.chat }) }
        })
      }
    },
    seen(ids) {
      for (const id of ids) if (known.has(id)) seen.add(id)
    },
    close() {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    },
  }
}

const plain = (text = '') => {
  const words = text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[ \t]*(#{1,6}|>)[ \t]+/gm, '').replace(/\*\*|`+/g, '').replace(/\s+/g, ' ').trim()
  const signs = [...words]
  return signs.length > MAX_TEXT ? `${signs.slice(0, MAX_TEXT - 1).join('')}…` : words
}

export const bodyOf = (notice, words) => (['reply', 'question'].includes(notice.kind) && notice.text) || words[notice.kind]
