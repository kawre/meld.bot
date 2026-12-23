// Porty: jedyne, co rdzeń wie o świecie zewnętrznym. Adaptery są w providers/, server/ i electron/.

/**
 * Pole ustawień dostawcy. Z tego opisu powstaje formularz, walidacja i odczyt z .env.
 * @typedef {object} Field
 * @property {string} name
 * @property {string} label
 * @property {'secret' | 'url' | 'text' | 'select'} type `secret` nigdy nie wraca do interfejsu
 * @property {boolean} [required]
 * @property {string} [default]
 * @property {string} [placeholder]
 * @property {string} [env] nazwa zmiennej środowiskowej na serwerze
 * @property {string} [boundTo] sekret: pole z adresem, pod który wolno go wysyłać
 */

/**
 * @typedef {object} ChatRequest
 * @property {string} chat identyfikator rozmowy, dla dostawców pamiętających kontekst; pusty to jednorazowe pytanie
 * @property {{role: 'user' | 'assistant', text: string, files: {name: string, kind: 'image' | 'text', data: string}[]}[]} messages
 * @property {boolean} think
 * @property {string} profile nazwa zestawu instrukcji, bezpieczna jako nazwa folderu
 * @property {string} instructions
 * @property {(used: number, limit: number) => void} [onContext] Stan okna kontekstu ostatniego wywołania.
 */

/**
 * Port dostawcy modelu. Nowa subskrypcja to jeden taki obiekt dopisany do listy
 * w providers/accounts.js.
 * @typedef {object} Provider
 * @property {string} id
 * @property {string} label
 * @property {Field[]} fields
 * @property {string} [via] program z kontem użytkownika, np. Codex; brak oznacza dostawcę na klucz
 * @property {string} [login] polecenie logowania w tym programie
 * @property {string} [install] strona z jego instalacją
 * @property {() => Promise<void>} [download] pobiera ten program, gdy użytkownik wybierze go w aplikacji
 * @property {{ start(): Promise<{ url: string, code: string | null }>, state(): string, enter(code: unknown): Promise<void> }} [signIn] logowanie w aplikacji
 * @property {string} [note] podpowiedź pod formularzem
 * @property {{label: string, url: string}} [link]
 * @property {() => Promise<{plan?: string, fields: Record<string, {value: string, options: {value: string, name: string}[]}>}>} [describe]
 *   dane znane dopiero po połączeniu, np. lista modeli; ChatError 'missing' to brak programu, 'setup' brak logowania
 * @property {() => Promise<import('../src/types.ts').Quota>} [limits]
 * @property {(request: ChatRequest, config: Record<string, string>, signal: AbortSignal) => Promise<Reply>} reply
 *   koniec iteracji to pełna odpowiedź, wszystko inne to ChatError
 */

/**
 * Odpowiedź w toku. Dostawca, który umie przyjąć wiadomość w trakcie, ma `steer` i oddaje `steered`
 * w miejscu, od którego ją uwzględnia. Bez tego zdarzenia dopisek wraca do użytkownika jako następne pytanie.
 * Dostawcy bez `steer` rdzeń sam przerywa i pyta ich ponownie.
 * @typedef {AsyncIterable<string | Step | Steered> & {steer?: (message: Note) => void}} Reply
 */

/** Wiadomość dopisana w trakcie odpowiedzi. @typedef {ChatRequest['messages'][number] & {id: string}} Note */
/** Tekst od ostatniego zdarzenia był komunikatem z pracy, nie odpowiedzią. @typedef {{step: true}} Step */
/** Od tego miejsca odpowiedź uwzględnia dopisek. @typedef {{steered: string}} Steered */

/**
 * Fragment odpowiedzi dla interfejsu; `notes` to komunikaty agenta z pracy.
 * @typedef {string | Step | Steered | {team: {agent: string, label: string, provider: string, model: string, task: string, state: 'working' | 'done' | 'failed', notes: string[], text?: string}[]}} Part
 */

/**
 * @typedef {object} SavedSettings
 * @property {string} [provider] konto domyślne
 * @property {number} [rev] rośnie z każdą zmianą konta; agenci mają własne
 * @property {Record<string, Record<string, string>>} values
 * @property {Record<string, {provider: string, model: string, think: boolean, notes: string, rev?: number, custom?: {name: string, role: string, shape: string, color: string}}>} [agents] ustawienia agentów; `custom` mają utworzeni przez użytkownika
 */

/**
 * Port zapisu ustawień. Bez `save` ustawienia są tylko do odczytu.
 * @typedef {object} Settings
 * @property {() => SavedSettings} load
 * @property {(next: SavedSettings) => void} [save]
 */

/**
 * Port trwałej pamięci wspólnego serwera. `rev` rośnie z każdą zmianą dowolnej rozmowy, więc urządzenie pyta tylko o nowsze.
 * @typedef {object} Store
 * @property {string} id rozpoznaje bazę; inna baza to inny identyfikator
 * @property {() => ChatRow[]} readChats
 * @property {(row: ChatRow) => void} writeChat
 * @property {(name: string) => any} readDoc `undefined`, gdy nic nie zapisano
 * @property {(name: string, data: any) => void} writeDoc
 * @property {() => void} close
 */

/**
 * `removed` to czas usunięcia. Sama treść znika później, żeby dało się ją jeszcze przywrócić.
 * @typedef {{id: string, rev: number, removed: number | null, chat: import('../src/types.ts').Chat | null}} ChatRow
 */

/**
 * Port sejfu na klucze API. Bez niego kluczy nie da się ani odczytać, ani zapisać.
 * @typedef {{kind: string, seal: (text: string) => string, open: (sealed: string) => string}} Vault
 */

/** Błąd zrozumiały dla użytkownika. */
export class ChatError extends Error {
  /**
   * @param {'setup' | 'missing' | 'limit' | 'network' | 'model' | 'invalid' | 'not-found' | 'conflict' | 'forbidden'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
