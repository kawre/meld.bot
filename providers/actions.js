// What an agent is doing, for the people watching: a tool call as one short action.
import { redact } from '../core/secrets.js'
import { COMPUTER, TEAM } from './process.js'

const MAX_DETAIL = 300
const MAX_READ = 20_000
const HIDDEN = '•••'
const short = (text) => (typeof text === 'string' ? redact(text.slice(0, MAX_READ)).replace(/\s+/g, ' ').trim().slice(0, MAX_DETAIL) : '')

/**
 * @param {string} tool name of the tool, possibly with its server in front, e.g. mcp__meldbot_computer__shell
 * @param {Record<string, any>} [input]
 * @returns {{kind: string, detail: string} | null} null for Meldbot's own tools, which report by themselves
 */
export function describeTool(tool, input) {
  if (tool.includes(TEAM) || tool === 'ToolSearch') return null
  const name = tool.split('__').at(-1)
  const { command, query, url, element, startElement } = input ?? {}
  if (['shell', 'Bash', 'PowerShell'].includes(name)) return { kind: 'command', detail: short(command) }
  if (name === 'WebSearch') return { kind: 'search', detail: short(query) }
  // Typed text is left out, because it may be a password.
  if (name.startsWith('browser_')) return { kind: 'browser', detail: short(url ?? element ?? startElement) }
  return { kind: 'tool', detail: short(name) }
}

/** An action whose name the program gives itself. */
export const action = (kind, detail) => ({ kind, detail: short(detail) })

const nameOf = (tool) => tool.split('__').at(-1)
export const isRoutine = (tool) => tool === 'WebSearch' || tool.startsWith(`mcp__${COMPUTER}__`)

export function inputOf(tool, input) {
  if (typeof input?.command === 'string') return input.command
  if (!nameOf(tool).startsWith('browser_')) return input
  const { text, value, values, key, fields, ...rest } = input ?? {}
  return {
    ...rest,
    ...((text ?? value ?? values) !== undefined && { text: HIDDEN }),
    ...(key !== undefined && { key: String(key).length > 1 ? key : HIDDEN }),
    ...(Array.isArray(fields) && { fields: fields.map(({ value: _, ...field }) => ({ ...field, value: HIDDEN })) }),
  }
}

export function resultOf(tool, content) {
  const text = typeof content === 'string' ? content : [content].flat().map((part) => part?.text ?? part?.content?.text ?? '').filter(Boolean).join('\n')
  if (!nameOf(tool).startsWith('browser_')) return text
  return text.split('\n').filter((line) => /^[-*\s]*Page (?:URL|Title):/.test(line)).join('\n')
}
