export type Question = {
  title: string
  /** Name of the button that saves. */
  action: string
  value?: string
  /** What saving will do. */
  note?: string
  /** A text of several lines; the system prompt on iPhone has only one. */
  multiline?: boolean
  secret?: boolean
  /** An empty answer counts too. */
  empty?: boolean
  onAnswer(text: string): void
  onCancel?(): void
}
