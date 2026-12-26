// The only place with visual values. The computer gets them as CSS variables (css.ts), the phone through mobile/src/theme.ts.
// No imports, so that vite.config.ts and tests can read them too.

const light = {
  paper: '#ffffff',
  rail: '#fafafa',
  ink: '#111111',
  muted: '#6b6b70',
  raised: '#f4f4f5',
  mine: '#e6e6e8',
  pressed: '#e4e4e7',
  active: '#ececee',
  line: '#e4e4e7',
  edge: '#dcdce0',
  error: '#b3261e',
}

const dark: typeof light = {
  /** Background of the chat and of phone screens. */
  paper: '#121212',
  /** The frame around the chat on the computer. */
  rail: '#0e0e0e',
  ink: '#f5f5f5',
  muted: '#9a9a9a',
  /** Surfaces above the background: bubbles, fields, menus, cards. */
  raised: '#1f1f1f',
  /** The user's bubble. */
  mine: '#3c3c3c',
  pressed: '#303030',
  active: '#202020',
  line: '#292929',
  edge: '#393939',
  error: '#ff8a80',
}

export const palette = { light, dark }

/** The same in the light and dark theme. */
export const signal = {
  /** The lead's star, unread and an active filter. */
  accent: '#f69412',
  /** A mark on an agent's color or the accent. */
  onAccent: '#181620',
  /** Connected. */
  good: '#58dfbd',
  /** The fill of context and subscription meters. */
  meter: '#2483e5',
  /** The system's delete red on the phone. */
  danger: '#ff453a',
  white: '#ffffff',
}

/** How much ink is laid over any background. Hover is weaker than selection. */
export const veil = { hover: 0.045, soft: 0.08, firm: 0.12 }
/** Dimming of the screen under a window or menu. */
export const scrim = 'rgba(0, 0, 0, 0.5)'
export const shadow = {
  subtle: '0 2px 8px rgb(0 0 0 / 0.06), 0 1px 2px rgb(0 0 0 / 0.04)',
  low: '0 8px 28px rgb(0 0 0 / 0.2)',
  high: '0 14px 40px rgb(0 0 0 / 0.26)',
}
export const darkShadow = { subtle: '0 2px 10px rgb(0 0 0 / 0.35), 0 1px 2px rgb(0 0 0 / 0.25)' }

/** A #rrggbb color with transparency. */
export function fade(color: string, alpha: number) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Loading shows only when it takes longer than this, in milliseconds. */
export const spinnerDelay = 300

/** Round buttons: the diameter and the icon inside. */
export const round = {
  /** Removing an attachment. */
  tiny: { box: 22, icon: 12 },
  /** The top bar on the computer. */
  small: { box: 28, icon: 15 },
  medium: { box: 32, icon: 16 },
  /** The message field on the phone, "to bottom" and framed buttons on the computer. */
  large: { box: 36, icon: 17 },
  /** A floating button on the phone, the same as those the system draws in the top bar. */
  float: { box: 44, icon: 24 },
}
/** The type iOS draws top bar icons with; always at the large symbol scale. */
export const barIcon = 17

/** Height of labelled buttons and fields. The phone takes `large` by default, the computer `medium`. */
export const control = { tiny: 32, small: 36, medium: 44, large: 50 }
/** The smallest round button in a browser controlled by a finger. */
export const touch = 40
/** The lowest row: one line and two lines. */
export const row = { desktop: { small: 36, medium: 48 }, phone: { medium: 48, large: 60 } }
/** A dot: unread, account state, an active filter. */
export const dot = 8
export const radius = { small: 12, medium: 14, large: 18, card: 26 }
/** Distance of content and floating buttons from the side of the phone screen. */
export const side = 16
/** The window's top bar; electron/main.js gives the system buttons the same height. */
export const titlebar = 40

/** Type sizes. Names from iOS, so on the phone each scales in its own way (Dynamic Type). */
export const type = {
  desktop: { title1: 28, title2: 24, title3: 18, field: 16, body: 15, subheadline: 14, footnote: 13, caption1: 12, caption2: 11 },
  phone: {
    title1: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
    title3: { fontSize: 20, lineHeight: 25, fontWeight: '600' },
    headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
    body: { fontSize: 17, lineHeight: 23 },
    subheadline: { fontSize: 15, lineHeight: 20 },
    footnote: { fontSize: 13, lineHeight: 18 },
    caption1: { fontSize: 12, lineHeight: 16 },
  },
} as const

/** Pressed and disabled. */
export const opacity = { pressed: 0.6, disabled: 0.4 }

type Curve = readonly [number, number, number, number]
export const motion = {
  ease: [0.3, 0.8, 0.3, 1] as Curve,
  /** A new bubble in the chat. */
  open: { duration: 255, curve: [0.36, 0.05, 0.22, 1] as Curve },
  /** A whole message from an agent. */
  arrive: { duration: 380, rise: 10 },
  /** The bubble grows, e.g. when a team card changes. */
  grow: { duration: 180 },
}
export const bezier = (curve: Curve) => `cubic-bezier(${curve.join(', ')})`
