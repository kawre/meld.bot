export type Place = {
  /** Obecne przewinięcie, wysokość treści i widoku. */
  scroll: number
  content: number
  view: number
  /** Ile dołu ekranu zasłaniają pole i klawiatura: przedtem i teraz. */
  before: number
  now: number
  /** Czytelnik stoi na końcu rozmowy. */
  pinned: boolean
  /** Palec właśnie ściąga klawiaturę, więc to on przewija. */
  touching: boolean
}

/** Gdzie ma stać rozmowa po zmianie zasłoniętego miejsca; `null`, gdy zostaje tam, gdzie jest. */
export function stick({ scroll, content, view, before, now, pinned, touching }: Place) {
  'worklet'
  const end = Math.max(content + now - view, 0)
  if (touching) return scroll > end ? end : null
  if (pinned) return end
  return Math.min(Math.max(scroll + now - before, 0), end)
}
