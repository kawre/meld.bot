import { useWindowDimensions } from 'react-native'
import { round } from '../../src/design/tokens'

/** A round button with a gap from the card's edge. */
export const BUTTON = round.large.box
export const EDGE = 8
/** Space above and below the text. */
export const ABOVE = 14
export const BELOW = 6

/** Dimensions of the card with the message field; they grow with the system text size. */
export function useCard() {
  const line = 20.5 * useWindowDimensions().fontScale
  /** The field with a single line of text. */
  const field = Math.max(44, ABOVE + line + BELOW)
  /** The row of buttons, and also the whole folded capsule. */
  const row = Math.max(BUTTON + 2 * EDGE, line + ABOVE + BELOW)
  // This much is missing for the text to be centered in the capsule.
  const above = (row - line) / 2 - ABOVE
  return { field, row, above, below: row - field - above }
}
