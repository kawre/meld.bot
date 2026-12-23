export type Place = {
  /** Current scroll position, content height and view height. */
  scroll: number
  content: number
  view: number
  /** How much of the bottom of the screen the field and keyboard cover: before and now. */
  before: number
  now: number
  /** The reader is at the end of the chat. */
  pinned: boolean
  /** A finger is pulling the keyboard down, so the finger does the scrolling. */
  touching: boolean
}

/** Where the chat should be after the covered space changes; `null` when it stays where it is. */
export function stick({ scroll, content, view, before, now, pinned, touching }: Place) {
  'worklet'
  const end = Math.max(content + now - view, 0)
  if (touching) return scroll > end ? end : null
  if (pinned) return end
  return Math.min(Math.max(scroll + now - before, 0), end)
}
