import type { ComponentType } from 'react'

// Port wyglądu agentów. Same typy, bez DOM-u, więc korzysta z niego także telefon.

export type Appearance = {
  /** Jeden z `shapes` skórki, zapisany u agenta (a-z, do 20 znaków). Może pochodzić z innej skórki. */
  shape: string
  /** Dowolny kolor #rrggbb. */
  color: string
  /** Mina, np. `curious`. Też może pochodzić z innej skórki. */
  expression: string
}

/**
 * Mały awatar, duża postać na ekranie początkowym albo postać pod ostatnią odpowiedzią.
 * Duża zostawia wokół rysunku ok. 10% pustego miejsca, bo teksty podchodzą pod jej pole.
 */
export type Variant = 'flat' | 'large' | 'companion'

/** Postać stoi, robi minę po najechaniu albo pracuje. O tym, kiedy i jak długo, decyduje aplikacja. */
export type Activity = 'idle' | 'glance' | 'working'

export type FigureProps = {
  look: Appearance
  variant: Variant
  activity: Activity
  /** Bok rysunku w px. Miejsce na ekranie wyznacza aplikacja, a postać je wypełnia. */
  size: number
}

export type Skin = {
  /** Kształty do wyboru w oknie agenta. */
  shapes: readonly string[]
  /** Kształt, od którego zaczyna nowy agent. */
  newShape: string
  /** Miny na najechanie: aplikacja losuje jedną i podaje ją jako `expression`. */
  glances: readonly string[]
  /** Rysuje jeden element. Nieznany kształt i minę zastępuje własnymi domyślnymi. */
  Figure: ComponentType<FigureProps>
  /** Sam znak pracy, bez postaci: plakietka w rogu awatara. Też jeden element. */
  Working: ComponentType<{ color: string }>
}
