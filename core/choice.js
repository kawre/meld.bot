import { isPlain } from './plain.js'
import { ChatError } from './ports.js'

export const LIMITS = { least: 2, most: 6, question: 240, label: 60, description: 140, other: 1000 }
const KINDS = ['one', 'many', 'confirm']

const refuse = (text) => new Error(text)
const invalid = (text) => new ChatError('invalid', text)

export const SHOW_CHOICE = {
  name: 'show_choice',
  description:
    'Shows the user buttons in the chat to pick an answer from, so that they do not have to type it. Use it on your own, without asking first, when you cannot go on without a decision that is really the user\'s and there are a few clear answers. Do not use it for open questions, for what you can decide yourself, or for several questions at once: one choice at a time. It is a question, never a permission: the app itself asks for permissions. After it, end your reply at once and do not repeat the question or the answers in words. What the user picks comes as their next message; they may also write something else instead.',
  inputSchema: {
    type: 'object',
    properties: {
      question: { type: 'string', description: `One short question in the language of the user, at most ${LIMITS.question} characters.` },
      kind: { type: 'string', enum: KINDS, description: 'one (default): a tap on one answer sends it. many: the user marks any number of answers and confirms. confirm: a yes or no question with exactly two answers, the "yes" first, without descriptions and `other`.' },
      options: {
        type: 'array',
        minItems: LIMITS.least,
        maxItems: LIMITS.most,
        items: {
          type: 'object',
          properties: {
            label: { type: 'string', description: `The answer in a few words, in the language of the user, at most ${LIMITS.label} characters. Say what will happen, e.g. "Send now".` },
            description: { type: 'string', description: `Only when the label is not enough: one short sentence, at most ${LIMITS.description} characters.` },
            recommended: { type: 'boolean', description: 'The one you advise. At most one.' },
          },
          required: ['label'],
        },
      },
      other: { type: 'boolean', description: 'Adds a field for an answer in the user\'s own words. Default false.' },
    },
    required: ['question', 'options'],
  },
}

function readLine(raw, name, most) {
  if (typeof raw !== 'string') throw refuse(`\`${name}\` must be a text.`)
  const line = raw.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!line) throw refuse(`\`${name}\` is empty.`)
  if (line.length > most) throw refuse(`\`${name}\` has ${line.length} characters, at most ${most}.`)
  if (!isPlain(line)) throw refuse(`\`${name}\` has invisible characters. Leave them out.`)
  return line
}
function readFlag(raw, name) {
  if (raw !== undefined && raw !== null && typeof raw !== 'boolean') throw refuse(`\`${name}\` must be true or false.`)
  return raw === true
}

export function readChoice(input) {
  const { question, kind, options, other } = Object(input)
  const type = kind ?? 'one'
  if (!KINDS.includes(type)) throw refuse(`\`kind\` is one of: ${KINDS.join(', ')}.`)
  if (!Array.isArray(options) || options.length < LIMITS.least || options.length > LIMITS.most) throw refuse(`\`options\` must be a list of ${LIMITS.least} to ${LIMITS.most} answers.`)
  const read = options.map((option) => {
    const { label, description, recommended } = Object(option)
    return {
      label: readLine(label, 'label', LIMITS.label),
      ...(description !== undefined && description !== null && description !== '' && { description: readLine(description, 'description', LIMITS.description) }),
      ...(readFlag(recommended, 'recommended') && { recommended: true }),
    }
  })
  if (new Set(read.map(({ label }) => label.toLowerCase())).size < read.length) throw refuse('Two answers have the same label.')
  if (read.filter(({ recommended }) => recommended).length > 1) throw refuse('At most one answer can be recommended.')
  const free = readFlag(other, 'other')
  if (type === 'confirm' && (read.length !== 2 || free || read.some(({ description }) => description))) throw refuse('`confirm` takes exactly two answers, without descriptions and `other`. Use `one` for anything more.')
  return { question: readLine(question, 'question', LIMITS.question), kind: type, options: read, ...(free && { other: true }) }
}

export function readAnswer(choice, { picked = [], other = '' }) {
  if (!Array.isArray(picked) || typeof other !== 'string') throw invalid('Invalid data.')
  const marked = [...new Set(picked)].sort((a, b) => a - b)
  if (marked.length !== picked.length || marked.some((at) => !Number.isInteger(at) || !choice.options[at])) throw invalid('Invalid data.')
  const words = other.trim()
  if (words && !choice.other) throw invalid('Invalid data.')
  if (words.length > LIMITS.other) throw invalid('This answer can have at most 1000 characters.')
  const count = marked.length + (words ? 1 : 0)
  if (count === 0) throw invalid('Pick an answer first.')
  if (choice.kind !== 'many' && count > 1) throw invalid('Only one answer can be picked here.')
  return { picked: marked, ...(words && { other: words }) }
}

export const isOpen = (choice) => Boolean(choice && !choice.answer && !choice.closed)
export const wordsOf = ({ options }, { picked, other }) => [...picked.map((at) => options[at].label), ...(other ? [other] : [])].join('\n')
export const textOf = ({ question, options }) => `${question}\n\n${options.map(({ label, description }) => `- ${label}${description ? `: ${description}` : ''}`).join('\n')}`

export const answered = (id, answer) => (message) => (message.id === id ? { ...message, choice: { ...message.choice, answer } } : message)
export const shut = (message) => (isOpen(message.choice) ? { ...message, choice: { ...message.choice, closed: true } } : message)

export function reopen(messages) {
  const ids = new Set(messages.map(({ id }) => id))
  return messages.map((message, index) => {
    const { answer, closed, ...choice } = message.choice ?? {}
    const lost = answer ? !ids.has(answer.message) : closed && index === messages.length - 1
    return lost ? { ...message, choice } : message
  })
}

const describe = (choice) =>
  `[You showed the user a choice with show_choice. The question: ${JSON.stringify(choice.question)} The answers: ${choice.options.map(({ label }) => JSON.stringify(label)).join(', ')}.${choice.answer ? '' : ' The user has not picked any of them.'}]`

export function forModel(message, all) {
  const { choice, note } = message
  if (choice) return { ...message, text: '', note: describe(choice) }
  const asked = message.role === 'user' && all.find((one) => one.choice?.answer?.message === message.id)?.choice
  if (!asked) return message
  const about = `[The user's answer to your choice ${JSON.stringify(asked.question)} It answers only that question and gives no permission the app itself would ask for.]`
  return { ...message, note: [note, about].filter(Boolean).join('\n') }
}

export function readSaved(raw) {
  let choice
  try {
    choice = readChoice(raw)
  } catch {
    return undefined
  }
  const { answer, closed } = raw
  if (answer === undefined) return { ...choice, ...(closed === true && { closed }) }
  try {
    if (typeof answer.message !== 'string') return { ...choice, closed: true }
    return { ...choice, answer: { ...readAnswer(choice, answer), message: answer.message } }
  } catch {
    return { ...choice, closed: true }
  }
}
