// Interface texts. The English text is the key; other languages have a catalog like pl.ts.
// Values go in braces: t('Remove file {name}', { name }).
// The server always speaks English, so what comes from it goes through `fromServer`.
import { useSyncExternalStore } from 'react'
import { server, ui } from './pl.ts'

export type Text = keyof typeof ui | keyof typeof server
export type Language = 'en' | 'pl'
/** `system` follows the device. */
export type LanguageChoice = Language | 'system'
type Values = Record<string, string | number>

/** A new language: a catalog with the same keys, added to both lists. */
const catalogs: Record<Exclude<Language, 'en'>, { all: Record<Text, string>; server: Record<keyof typeof server, string> }> = {
  pl: { all: { ...ui, ...server }, server },
}
export const languages: { value: Language; name: string }[] = [
  { value: 'en', name: 'English' },
  { value: 'pl', name: 'Polski' },
]

let current: Language = 'en'
const listeners = new Set<() => void>()

const isLanguage = (value: unknown): value is Language => languages.some((one) => one.value === value)

/** The first of the device's languages that the app knows, otherwise English. */
export const pickLanguage = (choice: unknown, preferred: readonly string[]): Language =>
  isLanguage(choice) ? choice : preferred.map((tag) => tag.toLowerCase().split('-')[0]).find(isLanguage) ?? 'en'

export function setLanguage(next: Language) {
  if (next === current) return
  current = next
  for (const listener of listeners) listener()
}

export const onLanguage = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const read = () => current
/** Redraws the component when the language changes. */
export const useLanguage = () => useSyncExternalStore(onLanguage, read, read)

const fill = (text: string, values: Values) => text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole))

export function t(text: Text, values?: Values) {
  const found = current === 'en' ? text : catalogs[current].all[text]
  return values ? fill(found, values) : found
}

type Pattern = { match: RegExp; names: string[]; text: string }
const patterns = new Map<Language, Pattern[]>()

function patternsOf(language: Exclude<Language, 'en'>) {
  const known = patterns.get(language)
  if (known) return known
  const made = Object.entries(catalogs[language].server).filter(([key]) => key.includes('{')).map(([key, text]) => ({
    match: new RegExp(`^${key.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '(.+?)')}$`, 's'),
    names: [...key.matchAll(/\{(\w+)\}/g)].map(([, name]) => name),
    text,
  }))
  patterns.set(language, made)
  return made
}

/** Translates a text from the server. An unknown one, e.g. from another version or from the model, stays as it is. */
export function fromServer(text: string) {
  if (current === 'en') return text
  const { all } = catalogs[current]
  const exact = Object.hasOwn(all, text) && all[text as Text]
  if (exact) return exact
  for (const { match, names, text: translated } of patternsOf(current)) {
    const found = match.exec(text)
    if (found) return fill(translated, Object.fromEntries(names.map((name, index) => [name, found[index + 1]])))
  }
  return text
}

/** The locale for dates and numbers. English follows the device's own variant. */
export function locale() {
  if (current !== 'en') return current
  const own = Intl.DateTimeFormat().resolvedOptions().locale
  return own.startsWith('en') ? own : 'en-GB'
}
