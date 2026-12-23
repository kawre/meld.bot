import type { ComponentProps, MouseEvent } from 'react'
import type { PressProps } from '../design/contract'
import { names } from './names'

type Html = Omit<ComponentProps<'button'>, keyof PressProps | 'type' | 'onClick' | 'aria-label' | 'aria-pressed'>
/** Atrybuty wspólne dla wszystkich przycisków na komputerze. */
export type PressExtras = Html & {
  onPress?(event: MouseEvent<HTMLButtonElement>): void
  /** Wysyła formularz, w którym leży. */
  submit?: boolean
  /** Przełącznik, który może zostać włączony. */
  pressed?: boolean
}

export function Press({ label, submit, pressed, onPress, className, ...rest }: PressProps & PressExtras) {
  return (
    <button
      type={submit ? 'submit' : 'button'}
      className={names('ui-press', className)}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onPress}
      {...rest}
    />
  )
}
