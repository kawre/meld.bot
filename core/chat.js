// Rdzeń: rozmowa i ustawienia. Nie zna HTTP, Electrona ani żadnego konkretnego dostawcy.
import { ChatError } from './ports.js'

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])
export const isLocal = (url) => LOCAL.has(url.hostname)

const profiles = new Map([
  ['meldbot', 'Jesteś Meld Botem. Pomagaj w codziennych sprawach. Trudne pojęcia tłumacz na prostym przykładzie.'],
  ['byte', 'Masz na imię Byte. Pomagasz programować. Wskaż przyczynę błędu, zaproponuj najmniejszą czytelną poprawkę i test. Odróżniaj wykonane testy od proponowanych.'],
  ['luna', 'Masz na imię Luna. Pomagasz pisać i redagować. Podaj gotowy tekst, zachowaj głos autora i fakty. Dopasuj ton do odbiorcy i usuń zbędne słowa.'],
  ['atlas', 'Masz na imię Atlas. Pomagasz podejmować decyzje i planować. Porównuj opcje według tych samych kryteriów, zaznacz założenia i zaproponuj pierwszy krok.'],
])

/**
 * @param {object} ports
 * @param {import('./ports.js').Provider[]} ports.providers pierwszy jest domyślny
 * @param {import('./ports.js').Settings} ports.settings
 */
export function createChat({ providers, settings }) {
  const find = (id) => providers.find((provider) => provider.id === id)
  const active = () => find(settings.load().provider) ?? providers[0]
  const configOf = ({ id, fields }) => {
    const saved = settings.load().values[id] ?? {}
    return Object.fromEntries(fields.map((field) => [field.name, saved[field.name] || field.default || '']))
  }
  const isReady = (provider) => {
    const config = configOf(provider)
    return provider.fields.every(({ name, required }) => !required || config[name])
  }

  return {
    editable: Boolean(settings.save),

    status() {
      const current = active()
      return {
        ready: isReady(current),
        provider: current.id,
        providers: providers.map((provider) => {
          const config = configOf(provider)
          const { id, label, via, login, install, note, link, fields, describe } = provider
          return {
            id,
            label,
            via,
            login,
            install,
            note,
            link,
            dynamic: Boolean(describe),
            fields: fields.map(({ name, label, type, required, placeholder, env }) => ({
              name,
              label,
              type,
              required,
              placeholder,
              env,
              filled: Boolean(config[name]),
              value: type === 'secret' ? '' : config[name],
            })),
          }
        }),
      }
    },

    async describe(id) {
      const provider = find(id)
      if (!provider?.describe) throw new ChatError('not-found', 'Nie ma takiego dostawcy.')
      return provider.describe()
    },

    configure({ provider: id, values }) {
      const provider = find(id)
      if (!provider || typeof values !== 'object' || !values) throw new ChatError('invalid', 'Nieprawidłowe ustawienia.')
      const next = readValues(provider.fields, values, configOf(provider))
      // Dane pozostałych dostawców zostają, żeby dało się wrócić bez ponownego wpisywania.
      settings.save({ provider: id, values: { ...settings.load().values, [id]: next } })
    },

    async reply({ chat, messages, think, agent }, signal) {
      const profile = profiles.has(agent) ? agent : 'meldbot'
      const provider = active()
      if (!isReady(provider)) throw new ChatError('setup', 'Model nie jest jeszcze podłączony. Uzupełnij ustawienia.')
      const request = {
        chat: typeof chat === 'string' ? chat : '',
        messages: readMessages(messages),
        think: Boolean(think),
        profile,
        instructions: `${profiles.get(profile)} Odpowiadaj zwięźle, w języku użytkownika, w Markdownie. Dzisiejsza data: ${new Date().toISOString().slice(0, 10)}.`,
      }
      return provider.reply(request, configOf(provider), signal)
    },
  }
}

function readValues(fields, values, current) {
  const invalid = (message) => new ChatError('invalid', message)
  const given = ({ name }) => (typeof values[name] === 'string' ? values[name].trim() : '')
  const next = {}
  for (const field of fields) {
    const { name, label, type, default: fallback = '' } = field
    next[name] = given(field) || (type === 'secret' || !(name in values) ? current[name] : fallback)
    if (type === 'secret' && !/^[\x21-\x7e]*$/.test(next[name])) throw invalid(`${label} zawiera niedozwolone znaki.`)
    if (type === 'url') {
      next[name] = next[name].replace(/\/+$/, '')
      const url = URL.parse(next[name])
      if (!url) throw invalid(`${label} jest nieprawidłowy.`)
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal(url))) {
        throw invalid(`${label} musi zaczynać się od https://.`)
      }
    }
  }
  for (const field of fields) {
    const { name, label, required, boundTo } = field
    if (required && !next[name]) throw invalid(`Uzupełnij pole „${label}”.`)
    // Zapisany sekret nie może po cichu trafić pod inny adres.
    if (boundTo && !given(field) && URL.parse(current[boundTo])?.origin !== URL.parse(next[boundTo])?.origin) {
      throw invalid(`${label}: podaj wartość dla nowego adresu.`)
    }
  }
  return next
}

function readMessages(messages) {
  const check = (condition) => {
    if (!condition) throw new ChatError('invalid', 'Nieprawidłowa wiadomość.')
  }
  check(Array.isArray(messages) && messages.at(-1)?.role === 'user')
  return messages.map((message) => {
    const { role, text, files = [] } = message ?? {}
    check((role === 'user' || role === 'assistant') && typeof text === 'string' && Array.isArray(files))
    for (const file of files) {
      check(typeof file?.data === 'string' && (file.kind !== 'image' || file.data.startsWith('data:image/')))
    }
    return { role, text, files: files.map(({ name, kind, data }) => ({ name: String(name), kind, data })) }
  })
}
