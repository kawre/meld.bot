export const CHARS_PER_TOKEN = 4
export const IMAGE_TOKENS = 1200
export const PDF_PAGE_TOKENS = 500

export function estimateText(text) {
  if (typeof text !== 'string' || !text) return 0
  return Math.ceil(text.length / CHARS_PER_TOKEN)
}

export function estimateAttachment(file) {
  if (!file || typeof file !== 'object') return 0
  if (Array.isArray(file.parts) && file.parts.length > 0) {
    return file.parts.reduce((sum, part) => sum + (part?.image ? IMAGE_TOKENS : estimateText(part?.text)), 0)
  }
  if (file.kind === 'image') return IMAGE_TOKENS
  if (file.kind === 'pdf') return Math.max(1, Number(file.pages) || 1) * PDF_PAGE_TOKENS
  if (file.kind === 'shown') return estimateText(file.name)
  return estimateText(file.data)
}

export function estimateDeeds(deeds) {
  if (!Array.isArray(deeds) || deeds.length === 0) return 0
  let total = 0
  for (const deed of deeds) {
    if (!deed || typeof deed !== 'object') continue
    total += estimateText(deed.detail) + estimateText(deed.input) + estimateText(deed.result)
  }
  return total
}

export function measurePrompt({ instructions = '', messages = [], older = false, deeds = [] }) {
  const list = Array.isArray(messages) ? messages : []
  const summary = older && list[0]?.role === 'assistant' ? estimateText(list[0].text) : 0
  const body = older && list[0]?.role === 'assistant' ? list.slice(1) : list
  let history = 0
  let attachments = 0
  for (const message of body) {
    if (!message || typeof message !== 'object') continue
    history += estimateText(message.text) + estimateText(message.note)
    if (Array.isArray(message.files)) {
      for (const file of message.files) attachments += estimateAttachment(file)
    }
  }
  const tools = estimateDeeds(deeds)
  return {
    instructions: estimateText(instructions),
    history,
    attachments,
    tools,
    ...(summary > 0 && { summary }),
  }
}
