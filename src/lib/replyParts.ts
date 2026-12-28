type Kind = 'prose' | 'table' | 'code'

export function replyParts<T>(blocks: T[], kindOf: (block: T) => Kind | null) {
  const parts: { kind: Kind; blocks: T[] }[] = []
  for (const block of blocks) {
    const kind = kindOf(block)
    if (!kind) continue
    const last = parts.at(-1)
    if (kind === 'prose' && last?.kind === 'prose') last.blocks.push(block)
    else parts.push({ kind, blocks: [block] })
  }
  return parts
}
