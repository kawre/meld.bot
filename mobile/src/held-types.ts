import type { Href, LinkMenuActionProps } from 'expo-router'
import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

type Named = { title: string; symbol?: LinkMenuActionProps['icon'] }
export type Command = Named & { destructive?: boolean; checked?: boolean; onPress(): void; items?: undefined }
/** Jedno polecenie albo podmenu z kolejnymi. */
export type HeldAction = Command | Named & { items: HeldAction[] }

export type HeldProps = {
  /** Polecenia w menu pod przytrzymaniem. */
  actions: HeldAction[]
  /** Dokąd prowadzi dotknięcie; przytrzymanie pokazuje wtedy podgląd tego ekranu. */
  href?: Href
  /** Co robi dotknięcie, które nigdzie nie prowadzi. */
  onPress?(): void
  style: StyleProp<ViewStyle>
  /** Opis całości dla czytnika ekranu. */
  label?: string
  accessible?: boolean
  /** Dla nagłówka, który się zwija. */
  expanded?: boolean
  children: ReactNode
}

/** Czytnik ekranu ma jedną płaską listę poleceń. */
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
