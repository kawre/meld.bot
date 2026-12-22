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
  /** Stan doręczenia wiadomości użytkownika. Starsze rozmowy nie mają potwierdzeń. */
  delivery?: 'received' | 'failed' | 'cancelled'
  /** Komunikat o nieudanej odpowiedzi, nie trafia do modelu. */
  error?: string
}

/** Trwa tylko w czasie żądania. Częściowa odpowiedź nie trafia do historii modelu. */
export type Turn = { accepted: boolean; reply: Message }

export type Chat = {
  agent?: import('./components/Agents').AgentId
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
  /** Wybrany dostawca. */
  provider: string
  providers: Provider[]
}

/** Opis dostawcy modelu, z którego powstaje formularz ustawień. */
export type Provider = {
  id: string
  label: string
  /** Program z kontem użytkownika, np. Codex. */
  via?: string
  /** Polecenie logowania w tym programie. */
  login?: string
  /** Strona z jego instalacją. */
  install?: string
  note?: string
  link?: { label: string; url: string }
  /** Część danych, np. listę modeli, trzeba dociągnąć przez GET /api/providers/:id. */
  dynamic: boolean
  fields: Field[]
}

export type Field = {
  name: string
  label: string
  type: 'secret' | 'url' | 'text' | 'select'
  required?: boolean
  placeholder?: string
  /** Zmienna środowiskowa, którą ustawia się pole na serwerze. */
  env?: string
  filled: boolean
  value: string
}

export type ProviderDetails = {
  /** Plan konta. */
  plan?: string
  fields: Record<string, { value: string; options: { value: string; name: string }[] }>
}

declare global {
  interface Window {
    /** Wystawiane przez electron/preload.cjs, w przeglądarce niezdefiniowane. */
    desktop?: { platform: string; setTheme(theme: Theme): void }
  }
}
