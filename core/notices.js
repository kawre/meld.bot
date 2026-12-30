import { isOpen } from './choice.js'

const PAUSE = 3000
const REPEAT = 20_000
const MAX_TEXT = 200

const isAnswer = ({ role, step, text, error, files, choice }) => role === 'assistant' && !step && (text || error || files || choice)
const isCall = ({ choice, error, text }) => isOpen(choice) || Boolean(error) || /[?？][^\p{L}\p{N}]*$/u.test(text ?? '')

export function createNotices({ find, asks, tell, pause = PAUSE, now = Date.now }) {
  const timers = new Map()
  const known = new Set()
  const seen = new Set()
  const worth = new Map()
  const rung = new Map()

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
  function repeats(id, quiet) {
    const last = rung.get(id)
    if (last && now() - last.at < REPEAT && (quiet || !last.quiet)) return true
    rung.set(id, { at: now(), quiet })
    return false
  }
  const titleOf = (chat) => (chat && !chat.main ? chat.title : 'Meld Bot')

  return {
    reply(id, quiet = false) {
      const said = find(id)?.messages.findLast(isAnswer)
      if (said && (!quiet || isCall(said))) worth.set(id, said.id)
      later(`chat ${id}`, () => {
        const wanted = worth.get(id)
        worth.delete(id)
        const chat = find(id)
        const last = chat?.unread && ((wanted && chat.messages.find((message) => message.id === wanted)) ?? chat.messages.findLast(isAnswer))
        if (!last) return
        const asked = isOpen(last.choice)
        const kind = asked ? 'question' : last.error ? 'failed' : 'reply'
        const text = plain(asked ? last.choice.question : last.text)
        const hushed = !wanted && !isCall(last)
        const again = repeats(id, hushed) && kind === 'reply'
        return { kind, title: titleOf(chat), chat: id, ...(text && { text }), ...(hushed && { quiet: true }), ...(again && { again }) }
      })
    },
    read(id) {
      worth.delete(id)
      rung.delete(id)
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
