import { Link } from 'expo-router'
import { Pressable, type PressableProps, type StyleProp, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native'
import { opacity } from '../../../src/design/tokens'
import { colors } from '../theme'
import { accessOf, type HeldAction, type HeldProps } from './held-types'
import { symbolOf } from './Icon'

/** Expo Router rozpoznaje pozycje menu po typie elementu, więc to zwykła funkcja, a nie komponent. */
function item(action: HeldAction, index: number) {
  const { title } = action
  const icon = action.icon && symbolOf(action.icon)
  // Dwie grupy mogą nazywać się tak samo.
  const key = `${index}-${title}`
  if (action.items) return <Link.Menu key={key} title={title} icon={icon}>{action.items.map(item)}</Link.Menu>
  return (
    <Link.MenuAction key={key} icon={icon} isOn={action.checked} destructive={action.destructive} onPress={action.onPress}>{title}</Link.MenuAction>
  )
}

/**
 * Systemowe menu kontekstowe. Expo Router podpina je tylko pod link, więc wiadomość i nagłówek grupy też nim są,
 * ale ich widok nie prowadzi donikąd.
 */
export function Held({ actions, href, onPress, style, label, accessible, expanded, children }: HeldProps) {
  const access: ViewProps = {
    accessible: accessible ?? Boolean(href ?? onPress),
    accessibilityLabel: label,
    accessibilityState: { expanded },
    ...accessOf(actions),
  }
  return (
    <Link href={href ?? '/chat'} asChild>
      <Link.Trigger>
        {href ? <Row {...access} look={style}>{children}</Row> : <Still {...access} look={style} onTap={onPress}>{children}</Still>}
      </Link.Trigger>
      {href ? <Link.Preview /> : null}
      <Link.Menu>{actions.map(item)}</Link.Menu>
    </Link>
  )
}

type Look = { look: StyleProp<ViewStyle> }

function Row({ look, ...props }: PressableProps & Look) {
  return <Pressable {...props} role="button" style={({ pressed }) => [look, pressed && { backgroundColor: colors.active }]} />
}

/** Bierze z linku tylko opis dla czytnika, a pomija jego przejście do ekranu. */
function Still({ look, onTap, children, accessible, accessibilityLabel, accessibilityState, accessibilityActions, onAccessibilityAction }: ViewProps & Look & { onTap?(): void }) {
  const access = { accessible, accessibilityLabel, accessibilityState, accessibilityActions, onAccessibilityAction }
  if (!onTap) return <View {...access} collapsable={false} style={StyleSheet.flatten(look)}>{children}</View>
  return (
    // Puste przytrzymanie sprawia, że puszczenie palca po otwarciu menu nie liczy się jako dotknięcie.
    <Pressable {...access} role="button" onPress={onTap} onLongPress={() => {}} delayLongPress={350} style={({ pressed }) => [look, pressed && styles.pressed]}>
      {children}
    </Pressable>
  )
}

const styles = StyleSheet.create({ pressed: { opacity: opacity.pressed } })
