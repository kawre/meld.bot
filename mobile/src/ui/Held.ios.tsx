import { Link } from 'expo-router'
import { Pressable, type PressableProps, type StyleProp, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native'
import { opacity } from '../../../src/design/tokens'
import { colors } from '../theme'
import { accessOf, type HeldAction, type HeldProps } from './held-types'
import { symbolOf } from './Icon'

/** Expo Router recognizes menu items by element type, so this is a plain function, not a component. */
function item(action: HeldAction, index: number) {
  const { title } = action
  const icon = action.icon && symbolOf(action.icon)
  // Two groups can have the same name.
  const key = `${index}-${title}`
  if (action.items) return <Link.Menu key={key} title={title} icon={icon}>{action.items.map(item)}</Link.Menu>
  return (
    <Link.MenuAction key={key} icon={icon} isOn={action.checked} destructive={action.destructive} onPress={action.onPress}>{title}</Link.MenuAction>
  )
}

/**
 * The system context menu. Expo Router attaches it only to a link, so a message and a group header are links too,
 * but their view leads nowhere.
 */
export function Held({ actions, heading, href, onPress, style, label, accessible, expanded, children }: HeldProps) {
  const access: ViewProps = {
    accessible: accessible ?? Boolean(href ?? onPress),
    accessibilityLabel: label,
    accessibilityHint: heading,
    accessibilityState: { expanded },
    ...accessOf(actions),
  }
  return (
    <Link href={href ?? '/chat'} asChild>
      <Link.Trigger>
        {href ? <Row {...access} look={style}>{children}</Row> : <Still {...access} look={style} onTap={onPress}>{children}</Still>}
      </Link.Trigger>
      {href ? <Link.Preview /> : null}
      <Link.Menu title={heading}>{actions.map(item)}</Link.Menu>
    </Link>
  )
}

type Look = { look: StyleProp<ViewStyle> }

function Row({ look, ...props }: PressableProps & Look) {
  return <Pressable {...props} role="button" style={({ pressed }) => [look, pressed && { backgroundColor: colors.active }]} />
}

/** Takes only the screen reader label from the link and skips its navigation to a screen. */
function Still({ look, onTap, children, accessible, accessibilityLabel, accessibilityHint, accessibilityState, accessibilityActions, onAccessibilityAction }: ViewProps & Look & { onTap?(): void }) {
  const access = { accessible, accessibilityLabel, accessibilityHint, accessibilityState, accessibilityActions, onAccessibilityAction }
  if (!onTap) return <View {...access} collapsable={false} style={StyleSheet.flatten(look)}>{children}</View>
  return (
    // An empty long press makes lifting the finger after the menu opens not count as a tap.
    <Pressable {...access} role="button" onPress={onTap} onLongPress={() => {}} delayLongPress={350} style={({ pressed }) => [look, pressed && styles.pressed]}>
      {children}
    </Pressable>
  )
}

const styles = StyleSheet.create({ pressed: { opacity: opacity.pressed } })
