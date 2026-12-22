import { Link } from 'expo-router'
import { Pressable, type PressableProps, type StyleProp, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native'
import type { HeldProps } from './held-types'
import { colors } from './theme'

/**
 * Systemowe menu kontekstowe. Expo Router podpina je tylko pod link, więc wiadomość też nim jest,
 * ale jej zwykły widok nie reaguje na dotknięcie.
 */
export function Held({ actions, href, style, label, accessible, children }: HeldProps) {
  const access: ViewProps = {
    accessible: accessible ?? Boolean(href),
    accessibilityLabel: label,
    accessibilityActions: actions.map(({ title }) => ({ name: title, label: title })),
    onAccessibilityAction: ({ nativeEvent }) => actions.find(({ title }) => title === nativeEvent.actionName)?.onPress(),
  }
  return (
    <Link href={href ?? '/chat'} asChild>
      <Link.Trigger>
        {href ? <Row {...access} look={style}>{children}</Row> : <Still {...access} look={style}>{children}</Still>}
      </Link.Trigger>
      {href ? <Link.Preview /> : null}
      <Link.Menu>
        {actions.map(({ title, symbol, destructive, onPress }) => (
          <Link.MenuAction key={title} icon={symbol} destructive={destructive} onPress={onPress}>{title}</Link.MenuAction>
        ))}
      </Link.Menu>
    </Link>
  )
}

type Look = { look: StyleProp<ViewStyle> }

function Row({ look, ...props }: PressableProps & Look) {
  return <Pressable {...props} role="button" style={({ pressed }) => [look, pressed && { backgroundColor: colors.active }]} />
}

function Still({ look, children, accessible, accessibilityLabel, accessibilityActions, onAccessibilityAction }: ViewProps & Look) {
  return (
    <View
      collapsable={false}
      accessible={accessible}
      accessibilityLabel={accessibilityLabel}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      style={StyleSheet.flatten(look)}
    >
      {children}
    </View>
  )
}
