// The chat as a single prompt, for programs that do not accept ready-made history.

/**
 * @param {import('../core/ports.js').ChatRequest['messages']} messages
 * @param {boolean} [whole] whether to include earlier messages and their attachments
 * @returns {({text: string} | {image: {url: string, type: string, data: string}})[]}
 */
export function toParts(messages, whole = true) {
  const last = messages.at(-1)
  const earlier = whole ? messages.slice(0, -1) : []
  const parts = []
  if (earlier.length > 0) {
    const lines = earlier.map(({ role, text, files, note }) =>
      [role === 'user' ? 'User:' : 'You:', ...files.map(({ name, kind }) => (kind === 'shown' ? `[you showed a picture: ${name}]` : `[file: ${name}]`)), ...(note ? [note] : []), text].join(' '),
    )
    parts.push({ text: `The chat so far:\n\n${lines.join('\n\n')}\n\nThe user's new message is at the end.` })
  }
  parts.push(...[...earlier, last].flatMap(({ files }) => files).flatMap(toFile))
  // What the app tells the model beside the user's words; the chat does not show it.
  if (last.note) parts.push({ text: last.note })
  if (last.text) parts.push({ text: last.text })
  return parts
}

export const LABELS =
  'The message you get holds the whole chat with the user, oldest first. What follows "User:" was written by the user and what follows "You:" is what you answered before; files come before the message they belong to. Answer only the last message of the user, and never write these labels yourself.'

export function toBlocks(messages, reminder) {
  const turns = []
  for (const { role, text, files, note } of messages) {
    const names = files.map(({ name, kind }) => (kind === 'shown' ? `[you showed a picture: ${name}]` : `[file: ${name}]`))
    const said = [...names, note, text].filter(Boolean).join('\n')
    if (role === 'user') turns.push(...files.flatMap(toFile), { text: `User:\n${said}` })
    else if (turns.at(-1)?.mine) turns.at(-1).text += `\n\n${said}`
    else turns.push({ text: `You:\n${said}`, mine: true })
  }
  return [...(reminder ? [{ text: reminder }] : []), ...turns.map(({ mine: _, ...part }) => part)]
}

function toFile({ name, kind, data, parts }) {
  if (parts) return parts.map((piece) => (piece.image ? toImage(piece.image) : piece))
  const image = kind === 'image' && toImage(data)
  if (image) return [image]
  return ['image', 'shown'].includes(kind) ? [] : [{ text: `File "${name}":\n\n${data}` }]
}

function toImage(url) {
  const found = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(url)
  return found && { image: { url, type: found[1], data: found[2] } }
}
