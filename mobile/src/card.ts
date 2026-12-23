import { useWindowDimensions } from 'react-native'
import { round } from '../../src/design/tokens'

/** Okrągły przycisk z odstępem od krawędzi karty. */
export const BUTTON = round.large.box
export const EDGE = 8
/** Miejsce nad tekstem i pod nim. */
export const ABOVE = 14
export const BELOW = 6

/** Wymiary karty z polem wiadomości; rosną razem z tekstem systemowym. */
export function useCard() {
  const line = 20.5 * useWindowDimensions().fontScale
  /** Pole z jednym wierszem tekstu. */
  const field = Math.max(44, ABOVE + line + BELOW)
  /** Rząd przycisków, a zarazem cała zwinięta kapsuła. */
  const row = Math.max(BUTTON + 2 * EDGE, line + ABOVE + BELOW)
  // Tyle brakuje, żeby tekst w kapsule stał na środku.
  const above = (row - line) / 2 - ABOVE
  return { field, row, above, below: row - field - above }
}
