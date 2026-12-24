// Skills: named instructions for a particular task. Global ones belong to every agent, private ones to a single agent.
import { ChatError } from './ports.js'

/** Instructions of one agent, or those for all agents. */
export const MAX_NOTES = 4000
export const LIMITS = { name: 40, about: 200, text: 20_000, count: 50 }

/** @typedef {{id: string, name: string, about: string, text: string}} Skill `about` says when to use it */

/** The name as typed after a slash: "Weekly menu" is /weekly-menu. */
export const slugOf = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')

/** @param {Skill[]} skills */
export const findSkill = (skills, name) => skills.find((skill) => slugOf(skill.name) === slugOf(name))

/** The skill the user asked for at the start of a message, e.g. "/weekly-menu for two". */
export function calledSkill(skills, text) {
  const [, name] = /^\/(\S+)/.exec(text) ?? []
  return name && findSkill(skills, name)
}

/**
 * Checks skills from a device. Only known fields are taken.
 * @returns {Skill[]}
 */
export function readSkills(raw) {
  const fits = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max
  if (!Array.isArray(raw) || raw.length > LIMITS.count) throw new ChatError('invalid', 'Invalid skills.')
  const seen = new Set()
  return raw.map((one) => {
    const { id, name, about, text } = one ?? {}
    if (!/^[\w-]{1,64}$/.test(id) || !fits(name, LIMITS.name) || !slugOf(name) || !fits(about, LIMITS.about) || !fits(text, LIMITS.text)) {
      throw new ChatError('invalid', 'A skill needs a name, when to use it and instructions.')
    }
    if (seen.has(slugOf(name))) throw new ChatError('invalid', `There is already a skill named "${name.trim()}".`)
    seen.add(slugOf(name))
    return { id, name: name.trim(), about: about.trim(), text: text.trim() }
  })
}

/**
 * Reads a SKILL.md file, the format shared by many agent programs: a name and description between "---" lines, then instructions.
 * A file without them is all instructions, named after the file.
 */
export function parseSkill(content, file = '') {
  const [, head = '', body = content] = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/.exec(content) ?? []
  const field = (name) => {
    const lines = head.split(/\r?\n/)
    const at = lines.findIndex((line) => line.startsWith(`${name}:`))
    if (at < 0) return ''
    const first = lines[at].slice(name.length + 1).trim()
    if (first && !/^[>|][+-]?$/.test(first)) return first.replace(/^(["'])(.*)\1$/, '$2')
    // The value is a block below, indented.
    const rest = lines.slice(at + 1)
    const end = rest.findIndex((line) => line && !/^\s/.test(line))
    return rest.slice(0, end < 0 ? undefined : end).map((line) => line.trim()).filter(Boolean).join(' ')
  }
  const name = (field('name') || file.replace(/\.[^.]*$/, '')).replace(/[-_]+/g, ' ').trim()
  return {
    name: (name.charAt(0).toUpperCase() + name.slice(1)).slice(0, LIMITS.name),
    about: field('description').slice(0, LIMITS.about),
    text: (body ?? '').trim(),
  }
}
