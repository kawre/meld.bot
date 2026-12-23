export type Question = {
  title: string
  /** Name of the button that saves. */
  action: string
  value?: string
  onAnswer(text: string): void
}
