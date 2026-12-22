import { router } from 'expo-router'
import { Alert, Pressable } from 'react-native'
import type { HeldProps } from './held-types'
import { colors } from './theme'

/** Android: przytrzymanie otwiera okienko z tymi samymi poleceniami. iPhone ma Held.ios.tsx. */
export function Held({ actions, href, style, label, accessible, children }: HeldProps) {
  const choose = () => {
    // Samo usuwanie i tak pyta o zgodę, więc nie pytamy dwa razy.
    if (actions.length === 1 && actions[0].destructive) return actions[0].onPress()
    Alert.alert('Wiadomość', undefined, [
      ...actions.map(({ title, onPress }) => ({ text: title, onPress })),
      { text: 'Anuluj', style: 'cancel' },
    ], { cancelable: true })
  }
  return (
    <Pressable
      accessible={accessible ?? Boolean(href)}
      accessibilityLabel={label}
      accessibilityRole={href ? 'button' : undefined}
      accessibilityActions={actions.map(({ title }) => ({ name: title, label: title }))}
      onAccessibilityAction={({ nativeEvent }) => actions.find(({ title }) => title === nativeEvent.actionName)?.onPress()}
      onPress={href ? () => router.push(href) : undefined}
      onLongPress={choose}
      style={({ pressed }) => [style, href && pressed && { backgroundColor: colors.active }]}
    >
      {children}
    </Pressable>
  )
}
