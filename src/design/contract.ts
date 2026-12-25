import type { ReactNode } from 'react'
import type { round } from './tokens.ts'

// Components with the same names are in src/ui (computer) and mobile/src/ui (phone). Here are the properties that mean
// the same on both; what only one platform has is added by its own file.

/** The simplest button, with no look; the others are made from it. */
export type PressProps = {
  /** The name for the screen reader. May be missing when the content says it. */
  label?: string
  disabled?: boolean
  children?: ReactNode
}

/**
 * `strong` is the main action, `soft` lies on a raised surface, `floating` has its own frame above the content,
 * and `plain` has no background.
 */
export type RoundKind = 'plain' | 'floating' | 'soft' | 'strong'
export type RoundProps<Icon> = {
  icon: Icon
  label: string
  kind?: RoundKind
  size?: keyof typeof round
  disabled?: boolean
  busy?: boolean
}

export type ButtonKind = 'strong' | 'raised' | 'soft' | 'quiet'
export type ButtonProps<Icon> = {
  label: string
  /** A fuller name for the screen reader when the label alone is not enough. */
  about?: string
  icon?: Icon
  /** In place of an icon, e.g. an agent's face. */
  lead?: ReactNode
  trail?: ReactNode
  kind?: ButtonKind
  size?: 'tiny' | 'small' | 'medium' | 'large'
  disabled?: boolean
  /** Waiting for the server's answer. */
  busy?: boolean
}

export type FieldProps = {
  label: string
  /** Without its own background and height, because it lies in someone else's frame. */
  bare?: boolean
}

/** A row of a list or menu: something in front, text and something at the back. */
export type RowProps<Icon> = {
  title?: string
  note?: ReactNode
  icon?: Icon
  /** In place of an icon, e.g. an agent's face. */
  lead?: ReactNode
  trail?: ReactNode
  selected?: boolean
  /** In place of the title and note. */
  children?: ReactNode
}

export type SwitchProps = { label: string; note?: string }
export type SheetProps = { title: string; children: ReactNode }
export type EmptyProps<Icon> = { icon: Icon; text: string }
/** `large` stands alone in an empty place. */
export type SpinnerProps = { label?: string; size?: 'small' | 'large' }
export type DotProps = { color?: string }
