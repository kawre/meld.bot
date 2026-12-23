// What an agent is doing, for the people watching: a tool call as one short action.
import { TEAM } from './process.js'

const MAX_DETAIL = 300
const short = (text) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, MAX_DETAIL) : '')

/**
 * @param {string} tool name of the tool, possibly with its server in front, e.g. mcp__meldbot_computer__shell
 * @param {Record<string, any>} [input]
 * @returns {{kind: string, detail: string} | null} null for Meldbot's own tools, which report by themselves
 */
export function describeTool(tool, input) {
  if (tool.includes(TEAM)) return null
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
