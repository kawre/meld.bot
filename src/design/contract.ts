import type { ReactNode } from 'react'
import type { round } from './tokens.ts'

// Komponenty o tych samych nazwach są w src/ui (komputer) i mobile/src/ui (telefon). Tu są właściwości, które na obu
// znaczą to samo; to, co ma tylko jedna platforma, dopisuje jej własny plik.

/** Najprostszy przycisk, bez wyglądu; z niego są zrobione pozostałe. */
export type PressProps = {
  /** Nazwa dla czytnika ekranu. Może jej nie być, gdy mówi ją treść. */
  label?: string
  disabled?: boolean
  children?: ReactNode
}

/**
 * `strong` to główna czynność, `soft` leży na uniesionej powierzchni, `floating` ma własną ramkę nad treścią,
 * a `plain` nie ma tła.
 */
export type RoundKind = 'plain' | 'floating' | 'soft' | 'strong'
export type RoundProps<Icon> = {
  icon: Icon
  label: string
  kind?: RoundKind
  size?: keyof typeof round
  disabled?: boolean
}

export type ButtonKind = 'strong' | 'raised' | 'soft' | 'quiet'
export type ButtonProps<Icon> = {
  label: string
  /** Pełniejsza nazwa dla czytnika ekranu, gdy sam napis nie wystarcza. */
  about?: string
  icon?: Icon
  /** Zamiast ikony, np. twarz agenta. */
  lead?: ReactNode
  trail?: ReactNode
  kind?: ButtonKind
  size?: 'tiny' | 'small' | 'medium' | 'large'
  disabled?: boolean
  /** Czeka na odpowiedź serwera. */
  busy?: boolean
}

export type FieldProps = {
  label: string
  /** Bez własnego tła i wysokości, bo leży w cudzej ramce. */
  bare?: boolean
}

/** Wiersz listy albo menu: coś z przodu, tekst i coś z tyłu. */
export type RowProps<Icon> = {
  title?: string
  note?: ReactNode
  icon?: Icon
  /** Zamiast ikony, np. twarz agenta. */
  lead?: ReactNode
  trail?: ReactNode
  selected?: boolean
  /** Zamiast tytułu i dopisku. */
  children?: ReactNode
}

export type SwitchProps = { label: string; note?: string }
export type SheetProps = { title: string; children: ReactNode }
export type EmptyProps<Icon> = { icon: Icon; text: string }
export type DotProps = { color?: string }
