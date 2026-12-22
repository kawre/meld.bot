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
  /** Komunikat z pracy, po którym przyszło coś dalej. */
  step?: boolean
  /** Kto pracował nad odpowiedzią szefa. Nie trafia do modelu. */
  team?: Member[]
  /** Komunikat o nieudanej odpowiedzi, nie trafia do modelu. */
  error?: string
}

export type Member = {
  agent: import('./lib/agents').AgentId
  provider: string
  model: string
  /** Nazwa konta. */
  label: string
  task: string
  state: 'working' | 'done' | 'failed'
  /** Komunikaty z pracy; brak w starszych rozmowach. */
  notes?: string[]
  /** Wynik albo powód niepowodzenia. */
  text?: string
}

/**
 * Trwa tylko w czasie żądania. `tail` to wszystko po pytaniu: komunikaty z pracy, zespół, odpowiedź
 * i dopiski użytkownika. Dopisek bez `delivery` czeka, aż agent go uwzględni.
 */
export type Turn = { accepted: boolean; tail: Message[] }

/** Zdarzenie ze strumienia odpowiedzi. */
export type Part =
  | { type: 'text'; text: string }
  | { type: 'step' }
  | { type: 'steered'; steered: string }
  | { type: 'team'; team: Member[] }

export type Chat = {
  agent?: import('./lib/agents').AgentId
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
  /** Konta i modele agentów. */
  agents: Record<string, Assignment & { ready: boolean; assigned: boolean }>
  /** Dostawca domyślny. */
  provider: string
  providers: Provider[]
}

export type Assignment = {
  provider: string
  model: string
  /** Zawsze dłużej myśli, niezależnie od przełącznika w polu wiadomości. */
  think?: boolean
  /** Własne wskazówki użytkownika dla agenta. */
  notes?: string
  /** Nazwa i wygląd agenta utworzonego przez użytkownika. */
  custom?: import('./lib/agents').Look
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
