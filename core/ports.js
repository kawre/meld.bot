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
 * @property {string} chat identyfikator rozmowy, dla dostawców pamiętających kontekst
 * @property {{role: 'user' | 'assistant', text: string, files: {name: string, kind: 'image' | 'text', data: string}[]}[]} messages
 * @property {boolean} think
 * @property {string} profile identyfikator z listy dozwolonych profili
 * @property {string} instructions
 */

/**
 * Port dostawcy modelu. Nowa subskrypcja to jeden taki obiekt dopisany do listy
 * w providers/index.js (wszędzie) albo electron/local.js (tylko desktop).
 * @typedef {object} Provider
 * @property {string} id
 * @property {string} label
 * @property {Field[]} fields
 * @property {string} [via] program z kontem użytkownika, np. Codex; brak oznacza dostawcę na klucz
 * @property {string} [login] polecenie logowania w tym programie
 * @property {string} [install] strona z jego instalacją
 * @property {string} [note] podpowiedź pod formularzem
 * @property {{label: string, url: string}} [link]
 * @property {() => Promise<{plan?: string, fields: Record<string, {value: string, options: {value: string, name: string}[]}>}>} [describe]
 *   dane znane dopiero po połączeniu, np. lista modeli; ChatError 'missing' to brak programu, 'setup' brak logowania
 * @property {(request: ChatRequest, config: Record<string, string>, signal: AbortSignal) => Promise<AsyncIterable<string>>} reply
 *   kolejne fragmenty tekstu; koniec iteracji to pełna odpowiedź, wszystko inne to ChatError
 */

/**
 * Port zapisu ustawień. Bez `save` ustawienia są tylko do odczytu.
 * @typedef {object} Settings
 * @property {() => {provider?: string, values: Record<string, Record<string, string>>}} load
 * @property {(next: {provider: string, values: Record<string, Record<string, string>>}) => void} [save]
 */

/** Błąd zrozumiały dla użytkownika. */
export class ChatError extends Error {
  /**
   * @param {'setup' | 'missing' | 'limit' | 'network' | 'model' | 'invalid' | 'not-found'} code `setup` i `missing` otwierają ustawienia
   * @param {string} message
   */
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
