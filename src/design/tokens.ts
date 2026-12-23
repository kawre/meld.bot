// Jedyne miejsce z wartościami wyglądu. Komputer dostaje je jako zmienne CSS (css.ts), telefon przez mobile/src/theme.ts.
// Bez importów, żeby czytały je też vite.config.ts i testy.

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
  /** Tło rozmowy i ekranów telefonu. */
  paper: '#121212',
  /** Rama wokół rozmowy na komputerze. */
  rail: '#0e0e0e',
  ink: '#f5f5f5',
  muted: '#9a9a9a',
  /** Powierzchnie nad tłem: dymki, pola, menu, karty. */
  raised: '#1f1f1f',
  /** Dymek użytkownika. */
  mine: '#3c3c3c',
  pressed: '#303030',
  active: '#202020',
  line: '#292929',
  edge: '#393939',
  error: '#ff8a80',
}

export const palette = { light, dark }

/** Te same w jasnym i ciemnym motywie. */
export const signal = {
  /** Gwiazdka szefa, nieprzeczytane i włączony filtr. */
  accent: '#f69412',
  /** Znak na kolorze agenta albo akcentu. */
  onAccent: '#181620',
  /** Połączono. */
  good: '#58dfbd',
  /** Wypełnienie liczników kontekstu i subskrypcji. */
  meter: '#2483e5',
  /** Systemowa czerwień usuwania na telefonie. */
  danger: '#ff453a',
  white: '#ffffff',
}

/** Ile atramentu nakłada się na dowolne tło. Najechanie jest słabsze od zaznaczenia. */
export const veil = { hover: 0.045, soft: 0.08, firm: 0.12 }
/** Przygaszenie ekranu pod oknem albo menu. */
export const scrim = 'rgba(0, 0, 0, 0.5)'
export const shadow = { low: '0 8px 28px rgb(0 0 0 / 0.2)', high: '0 14px 40px rgb(0 0 0 / 0.26)' }

/** Kolor #rrggbb z przezroczystością. */
export function fade(color: string, alpha: number) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Okrągłe przyciski: średnica i ikona w środku. */
export const round = {
  /** Usuwanie załącznika. */
  tiny: { box: 22, icon: 12 },
  /** Górny pasek na komputerze. */
  small: { box: 28, icon: 15 },
  medium: { box: 32, icon: 16 },
  /** Pole wiadomości na telefonie, „na dół” i przyciski w ramce na komputerze. */
  large: { box: 36, icon: 17 },
  /** Pływający przycisk na telefonie, taki sam jak te, które w górnym pasku rysuje system. */
  float: { box: 44, icon: 24 },
}
/** Pismo, którym iOS rysuje ikony w górnym pasku; zawsze w dużej skali symbolu. */
export const barIcon = 17

/** Wysokość przycisków z napisem i pól. Telefon domyślnie bierze `large`, komputer `medium`. */
export const control = { tiny: 32, small: 36, medium: 44, large: 50 }
/** Najmniejszy okrągły przycisk w przeglądarce sterowanej palcem. */
export const touch = 40
/** Najniższy wiersz: jedna linia i dwie linie. */
export const row = { desktop: { small: 36, medium: 48 }, phone: { medium: 48, large: 60 } }
/** Kropka: nieprzeczytane, stan konta, włączony filtr. */
export const dot = 8
export const radius = { small: 12, medium: 14, large: 18, card: 26 }
/** Odstęp treści i pływających przycisków od boku ekranu telefonu. */
export const side = 16
/** Górny pasek okna; electron/main.js daje tyle samo przyciskom systemu. */
export const titlebar = 40

/** Rozmiary pisma. Nazwy z iOS, więc na telefonie każdy skaluje się po swojemu (Dynamic Type). */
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

/** Naciśnięte i wyłączone. */
export const opacity = { pressed: 0.6, disabled: 0.4 }

type Curve = readonly [number, number, number, number]
export const motion = {
  ease: [0.3, 0.8, 0.3, 1] as Curve,
  /** Nowy dymek w rozmowie. */
  open: { duration: 255, curve: [0.36, 0.05, 0.22, 1] as Curve },
  /** Dymek rośnie razem z odpowiedzią. */
  grow: { duration: 180 },
}
export const bezier = (curve: Curve) => `cubic-bezier(${curve.join(', ')})`
