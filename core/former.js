// Meldbot once had several agents. Their names are still in older chats, and steps of older workflows still name them.

/** Never leaves the code: the one agent of the app. Its files, tokens and chats are kept under this id. */
export const LEAD = 'meldbot'

const BUILT_IN = {
  byte: { name: 'Byte', role: 'programming, bugs, tests' },
  luna: { name: 'Luna', role: 'writing and editing texts' },
  atlas: { name: 'Atlas', role: 'planning, comparing options, decisions' },
}

/**
 * Everyone who once worked here, by id.
 * @param {Record<string, {custom?: {name: string, role: string}}>} [saved] agents from the settings
 * @returns {Record<string, {name: string, role: string}>}
 */
export const formerOf = (saved = {}) => ({
  ...BUILT_IN,
  ...Object.fromEntries(Object.entries(saved).flatMap(([id, job]) => (job?.custom ? [[id, { name: job.custom.name, role: job.custom.role }]] : []))),
})
