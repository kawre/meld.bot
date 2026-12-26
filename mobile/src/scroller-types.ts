import type { Ref } from 'react'
import type { ScrollViewProps } from 'react-native'
import type { SharedValue } from 'react-native-reanimated'
import type { Rise } from './useRise'

/** As much of the list view as the chat needs. */
export type ScrollHandle = { scrollToEnd(options?: { animated?: boolean }): void; scrollTo(options: { y: number; animated?: boolean }): void }

export type ScrollerProps = ScrollViewProps & {
  /** The ref passed by FlatList. */
  ref?: Ref<unknown>
  scroller: { current: ScrollHandle | null }
  /** Missing in the list preview. */
  rise?: Rise
  /** The reader is at the end of the chat. */
  pinned: SharedValue<boolean>
  /** New space at the bottom of the list. */
  onInset(bottom: number): void
}
