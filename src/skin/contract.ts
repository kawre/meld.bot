import type { ComponentType } from 'react'

// Port wyglądu agentów. Same typy, bez DOM-u, więc korzysta z niego także telefon.

export type Expression = 'curious' | 'attentive' | 'happy' | 'proud'

export type Appearance = {
  /** Jeden z `shapes` skórki, zapisany u agenta (a-z, do 20 znaków). Może pochodzić z innej skórki. */
  shape: string
  /** Dowolny kolor #rrggbb. */
  color: string
  expression: Expression
}

/**
 * Mały awatar, duża postać na ekranie początkowym albo postać pod ostatnią odpowiedzią.
 * Duża zostawia wokół rysunku ok. 10% pustego miejsca, bo teksty podchodzą pod jej pole.
 */
export type Variant = 'flat' | 'large' | 'companion'

/** Postać stoi, reaguje na najechanie albo pracuje. O tym, kiedy i jak długo, decyduje aplikacja. */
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
  /** Rysuje jeden element. Nieznany kształt zastępuje własnym domyślnym. */
  Figure: ComponentType<FigureProps>
  /** Sam znak pracy, bez postaci: plakietka w rogu awatara. Też jeden element. */
  Working: ComponentType<{ color: string }>
}
