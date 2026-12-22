import type { Ref } from 'react'
import type { ScrollViewProps } from 'react-native'
import type { SharedValue } from 'react-native-reanimated'
import type { Rise } from './useRise'

/** Tyle z widoku listy, ile potrzebuje rozmowa. */
export type ScrollHandle = { scrollToEnd(options?: { animated?: boolean }): void }

export type ScrollerProps = ScrollViewProps & {
  /** Ref, który podaje FlatList. */
  ref?: Ref<unknown>
  scroller: { current: ScrollHandle | null }
  /** Brak w podglądzie na liście. */
  rise?: Rise
  /** Czytelnik stoi na końcu rozmowy. */
  pinned: SharedValue<boolean>
  /** Nowe miejsce na dole listy. */
  onInset(bottom: number): void
}
