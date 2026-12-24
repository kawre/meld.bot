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
  for (const { name, kind, data, parts: pieces } of [...earlier, last].flatMap(({ files }) => files)) {
    const image = kind === 'image' && toImage(data)
    if (pieces) parts.push(...pieces.map((piece) => (piece.image ? toImage(piece.image) : piece)))
    else if (image) parts.push(image)
    else if (!['image', 'shown'].includes(kind)) parts.push({ text: `File "${name}":\n\n${data}` })
  }
  // What the app tells the model beside the user's words; the chat does not show it.
  if (last.note) parts.push({ text: last.note })
  if (last.text) parts.push({ text: last.text })
  return parts
}

function toImage(url) {
  const found = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(url)
  return found && { image: { url, type: found[1], data: found[2] } }
}
