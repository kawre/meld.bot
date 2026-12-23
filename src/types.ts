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
  context?: { provider: string; model: string; used: number; limit: number }
  /** Komunikat o nieudanej odpowiedzi, nie trafia do modelu. */
  error?: string
  /** Zabrakło klucza albo logowania, więc pomoże tylko zmiana ustawień. */
  refused?: boolean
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
 * Odpowiedź w toku. `tail` to wszystko po pytaniu: komunikaty z pracy, zespół, odpowiedź
 * i dopiski użytkownika. Dopisek bez `delivery` czeka, aż agent go uwzględni.
 */
export type Turn = { accepted: boolean; tail: Message[] }

/** Agent prosi o zgodę na polecenie. */
export type Ask = { id: string; title: string; detail: string }
/** `once` to zgoda na to jedno, `all` na wszystkie do końca odpowiedzi. */
export type Answer = 'once' | 'all' | false

/** Dane z numerem wersji, który rośnie z każdą zmianą. */
export type Versioned<T> = { rev: number; data: T }

/**
 * Zmiana we wspólnym serwerze. Pierwsza po połączeniu ma `store` i zawiera wszystko, czego urządzenie nie ma,
 * a przy `full` zastępuje całą jego pamięć. Rozmowy i odpowiedzi podają tylko końcówkę od pozycji `from`.
 */
export type HubEvent = {
  store?: string
  full?: boolean
  seq: number
  chats?: (Chat & { from?: number })[]
  removed?: string[]
  /** `more` to tekst dopisany do ostatniej wiadomości, null koniec odpowiedzi. */
  turns?: Record<string, { accepted: boolean; from: number; tail: Message[] } | { accepted: boolean; more: string } | null>
  layout?: Versioned<unknown>
  asks?: Ask[]
  /** Zmienili się agenci albo konta: trzeba pobrać stan. */
  status?: true
}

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
  /** Serwer czeka na kod dostępu. */
  locked: boolean
  protected: boolean
  /** Na tym połączeniu można zgodzić się na polecenie agenta. */
  safe: boolean
  /** Nazwa komputera, na którym działa serwer. */
  name?: string
  /** Wersja ustawień kont. */
  rev: number
  /** Konta i modele agentów. */
  agents: Record<string, Assignment & { ready: boolean; assigned: boolean; rev: number }>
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
  /** Wersja, na której pracował użytkownik. */
  rev?: number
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
  /** Serwer sam pobierze ten program, gdy użytkownik go wybierze. */
  downloads?: boolean
  /** Do konta loguje się w aplikacji. */
  signsIn?: boolean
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

export type QuotaWindow = { used: number; resetsAt?: number }
export type Quota = { fiveHour?: QuotaWindow; weekly?: QuotaWindow; rejected?: boolean }

export type ProviderDetails = {
  /** Plan konta. */
  plan?: string
  fields: Record<string, { value: string; options: { value: string; name: string }[] }>
}

declare global {
  interface Window {
    /** Wystawiane przez electron/preload.cjs, w przeglądarce niezdefiniowane. */
    desktop?: {
      platform: string
      /** Motyw wybrany w tej aplikacji, wspólny dla wszystkich serwerów. */
      theme?: Theme
      setTheme(theme: Theme): void
      /** Miga ikoną na pasku, gdy okno jest w tle. */
      callUser?(): void
      /** Okno serwerów: lista, dodawanie nowego (`add`) albo nowy kod do otwartego (`renew`). Tego i niższych brak, gdy okno zna tylko jeden serwer. */
      openServers?(why?: 'add' | 'renew'): void
      listServers?(): Promise<DesktopServer[]>
      /** Czas odpowiedzi w milisekundach albo null, gdy serwer milczy. Starsze wersje aplikacji tego nie mają. */
      measureServer?(id: string): Promise<number | null>
      pickServer?(id: string): void
      /** Nazwa otwartego serwera na liście, zamiast samego adresu. */
      nameServer?(name: string): void
    }
  }
}

/** Serwer z listy aplikacji na komputer. */
export type DesktopServer = {
  id: string
  name: string
  /** Wbudowany w tę aplikację. */
  here: boolean
  current: boolean
}
