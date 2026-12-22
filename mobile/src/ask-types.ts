export type Question = {
  title: string
  /** Nazwa przycisku, który zapisuje. */
  action: string
  value?: string
  onAnswer(text: string): void
}
