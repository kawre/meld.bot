import type { Href } from 'expo-router'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import type { IconName } from './Icon'

type Named = { title: string; icon?: IconName }
export type Command = Named & { destructive?: boolean; checked?: boolean; onPress(): void; items?: undefined }
/** One action, or a submenu with more. */
export type HeldAction = Command | Named & { items: HeldAction[]; /** Android shows them side by side, each by its title or else its icon. */ row?: boolean }

export type HeldProps = {
  /** Actions in the long-press menu. */
  actions: HeldAction[]
  /** A small line above the actions. */
  heading?: string
  /** Where a tap leads; a long press then shows a preview of that screen. */
  href?: Href
  /** What a tap that leads nowhere does. */
  onPress?(): void
  style: StyleProp<ViewStyle>
  /** A description of the whole for the screen reader. */
  label?: string
  accessible?: boolean
  /** For a header that folds. */
  expanded?: boolean
  children: ReactNode
}

/** The screen reader has a single flat list of actions. */
export function accessOf(actions: HeldAction[]) {
  const flat = actions.flatMap((action) =>
    action.items
      ? action.items.flatMap((one) => (one.items ? [] : [{ name: `${action.title}: ${one.title}`, run: one.onPress }]))
      : [{ name: action.title, run: action.onPress }])
  return {
    accessibilityActions: flat.map(({ name }) => ({ name, label: name })),
    onAccessibilityAction: ({ nativeEvent }: { nativeEvent: { actionName: string } }) =>
      flat.find(({ name }) => name === nativeEvent.actionName)?.run(),
  }
}
