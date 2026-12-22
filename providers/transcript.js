// Rozmowa jako jedno polecenie, dla programów, które nie przyjmują gotowej historii.

/**
 * @param {import('../core/ports.js').ChatRequest['messages']} messages
 * @param {boolean} [whole] czy dołączyć wcześniejsze wiadomości i ich załączniki
 * @returns {({text: string} | {image: {url: string, type: string, data: string}})[]}
 */
export function toParts(messages, whole = true) {
  const last = messages.at(-1)
  const earlier = whole ? messages.slice(0, -1) : []
  const parts = []
  if (earlier.length > 0) {
    const lines = earlier.map(({ role, text, files }) =>
      [role === 'user' ? 'Użytkownik:' : 'Ty:', ...files.map(({ name }) => `[plik: ${name}]`), text].join(' '),
    )
    parts.push({ text: `Dotychczasowa rozmowa:\n\n${lines.join('\n\n')}\n\nNowa wiadomość użytkownika jest na końcu.` })
  }
  for (const { name, kind, data } of [...earlier, last].flatMap(({ files }) => files)) {
    const image = kind === 'image' && /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(data)
    if (image) parts.push({ image: { url: data, type: image[1], data: image[2] } })
    else if (kind !== 'image') parts.push({ text: `Plik „${name}”:\n\n${data}` })
  }
  if (last.text) parts.push({ text: last.text })
  return parts
}
