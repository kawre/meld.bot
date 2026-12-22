export type Attachment = {
  name: string
  kind: 'image' | 'text'
  /** Obraz jako data URL albo treść pliku tekstowego. */
  data: string
}

export type Message = {
  id: string
  role: 'user' | 'assistant'
  text: string
  /** Czas wysłania; brak w rozmowach z pierwszych wersji. */
  at?: number
  files?: Attachment[]
  /** Komunikat o nieudanej odpowiedzi, nie trafia do modelu. */
  error?: string
}

export type Chat = {
  id: string
  title: string
  updatedAt: number
  /** Odpowiedź przyszła, gdy otwarta była inna rozmowa. */
  unread?: boolean
  messages: Message[]
}

export type Theme = 'system' | 'light' | 'dark'

/** Stan połączenia z modelem, zwracany przez GET /api/status. */
export type Status = {
  ready: boolean
  /** Ustawienia modelu można zmienić w aplikacji (desktop). */
  editable: boolean
  /** Serwer czeka na hasło dostępu. */
  locked: boolean
  protected: boolean
  baseUrl: string
  model: string
}

declare global {
  interface Window {
    /** Wystawiane przez electron/preload.cjs, w przeglądarce niezdefiniowane. */
    desktop?: { platform: string; setTheme(theme: Theme): void }
  }
}
