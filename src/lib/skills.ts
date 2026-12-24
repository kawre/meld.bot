import { findSkill, LIMITS, parseSkill, slugOf } from '../../core/skills.js'
import { t } from '../i18n/index.ts'
import type { Skill } from '../types.ts'

/** A skill being written; without an `id` it is new. */
export type SkillDraft = Omit<Skill, 'id'> & { id?: string }
export const emptySkill: SkillDraft = { name: '', about: '', text: '' }

// A browser without HTTPS and the phone have no `crypto.randomUUID`.
const newId = () => `skill-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** The list with the draft in it. Throws what to tell the user when the draft is not ready. */
export function keepSkill(skills: Skill[], draft: SkillDraft): Skill[] {
  const [name, about, text] = [draft.name, draft.about, draft.text].map((part) => part.trim())
  if (!slugOf(name) || !about || !text) throw new Error(t('A skill needs a name, when to use it and instructions.'))
  if (findSkill(skills.filter(({ id }) => id !== draft.id), name)) throw new Error(t('There is already a skill named "{name}".', { name }))
  const { id } = draft
  return id ? skills.map((one) => (one.id === id ? { id, name, about, text } : one)) : [...skills, { id: newId(), name, about, text }]
}

/** A SKILL.md file from another agent program, or any text file. `read` is called only when the size makes sense. */
export async function skillFromFile({ name, size }: { name: string; size: number }, read: () => Promise<string>): Promise<SkillDraft> {
  const draft = parseSkill(size <= 4 * LIMITS.text ? await read().catch(() => '') : '', name)
  if (!draft.text || draft.text.length > LIMITS.text) throw new Error(t('This file has no instructions or is too long.'))
  return draft
}

/** Shared skills the agent has besides its own; its own win when the names are the same. */
export const inheritedSkills = (own: Skill[], common: Skill[]) => common.filter(({ name }) => !findSkill(own, name))

/** How a message that starts with this skill begins. */
export const callOf = ({ name }: Pick<Skill, 'name'>) => `/${slugOf(name)} `

/** Skills to offer while only "/" and the beginning of a name are written. */
export function offeredSkills(skills: Skill[], text: string) {
  const query = /^\/(\S*)$/.exec(text)?.[1].toLowerCase()
  return query === undefined ? [] : skills.filter(({ name }) => slugOf(name).includes(query))
}

/** At most this many ways to start a chat, so that the first screen stays calm. */
const MOST = 5
/** What to start with: the agent's prompts and its own skills. The shared ones belong to nobody in particular. */
export const startersOf = (prompts: [title: string, text: string][], skills: Skill[] = []): (readonly [title: string, text: string])[] =>
  [...prompts, ...skills.map((skill) => [skill.name, callOf(skill)] as const)].slice(0, MOST)

/** Another starter replaces the previous one and leaves alone what the user has added after it. */
export const withStarter = (draft: string, previous: string, next: string) =>
  next + (draft.startsWith(previous) ? draft.slice(previous.length) : draft)
