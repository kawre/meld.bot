import type { Feeling } from '../types'
import type { ComponentType } from 'react'

// The port for the agents' look. Types only, no DOM, so the phone uses it too.

export type Appearance = {
  /** One of the skin's `shapes`, saved with the agent (a-z, up to 20 characters). May come from another skin. */
  shape: string
  /** Any #rrggbb color. */
  color: string
  /** An expression, e.g. `curious`. May also come from another skin. */
  expression: string
}

/** The look of a side thread in a notification: an icon and a colour from `core/marks.js`. */
export type Mark = { icon: string; color: string }

/** An avatar of any size, or the character below the last reply. */
export type Variant = 'flat' | 'companion'

/** The character stands, makes an expression on hover, or works. The app decides when and for how long. */
export type Activity = 'idle' | 'glance' | 'working'

/** From the character to what it looks at: `x` to the right and `y` down, each from -1 to 1. */
export type Direction = { x: number; y: number }

export type FigureProps = {
  look: Appearance
  lead?: boolean
  failed?: boolean
  reducedMotion?: boolean
  variant: Variant
  activity: Activity
  /** A feeling to show while working, e.g. `happy`. May be one this skin does not know. */
  feeling?: Feeling
  /** Something to look at, e.g. what the user is typing. Without it the character looks its usual way. */
  gaze?: Direction
  /** Side of the drawing in px. The app sets the space on the screen, and the character fills it. */
  size: number
}

export type Skin = {
  /** Shapes to choose from in the agent window. */
  shapes: readonly string[]
  /** The shape a new agent starts with. */
  newShape: string
  /** Expressions for hovering: the app draws one at random and passes it as `expression`. */
  glances: readonly string[]
  /** Draws a single element. Unknown shapes and expressions are replaced with its own defaults. */
  Figure: ComponentType<FigureProps>
  /** The work indicator alone, without a character: a badge in the avatar's corner. Also a single element. */
  Working: ComponentType<{ color: string }>
}
