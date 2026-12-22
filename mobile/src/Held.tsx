import { router } from 'expo-router'
import { Alert, Pressable } from 'react-native'
import type { HeldProps } from './held-types'
import { colors } from './theme'

/** Android: przytrzymanie otwiera okienko z tymi samymi poleceniami. iPhone ma Held.ios.tsx. */
export function Held({ actions, href, style, label, accessible, children }: HeldProps) {
  const choose = () => {
    Alert.alert(href ? 'Rozmowa' : 'Wiadomość', undefined, [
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
