// What a coding agent in another program says it is doing, as one line at the end of each of its messages.
const NAMES = {
  investigating: 'investigating', implementing: 'implementing', testing: 'testing',
  waiting_ci: 'waiting for CI', waiting_user: 'waiting for user', done: 'done', failed: 'failed',
}
/** @typedef {keyof typeof NAMES} TaskStatus */

export const ASK_STATUS = `\n\n[Added by Meldbot: end every message you write, also short progress notes, with a line of its own "Task status: <status>", where <status> is exactly one of: ${Object.values(NAMES).join(', ')}.]`

const LINE = /(?:^|\n)[ \t]*[*_`]*task status[*_`]*[ \t]*:[*_` \t]*([a-z ]+?)[*_`. \t]*$/i

/** Takes the status line off a message. An unknown status stays in the text. @returns {{text: string, status?: TaskStatus}} */
export function readStatus(message) {
  const text = message.trimEnd()
  const found = LINE.exec(text)
  const status = found && /** @type {TaskStatus[]} */ (Object.keys(NAMES)).find((key) => NAMES[key].toLowerCase() === found[1].toLowerCase())
  return status ? { text: text.slice(0, found.index).trimEnd(), status } : { text: message }
}
