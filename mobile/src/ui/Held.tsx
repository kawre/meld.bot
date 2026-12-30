import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius } from '../../../src/design/tokens'
import { colors } from '../theme'
import { accessOf, type HeldAction, type HeldProps } from './held-types'
import { Icon } from './Icon'
import { Label } from './Label'
import { Overlay } from './Overlay'
import { Press } from './Press'
import { Row } from './Row'

/** Android: a long press slides the same actions up from the bottom. iPhone has Held.ios.tsx. */
export function Held({ actions, heading, href, onPress, style, label, accessible, expanded, children }: HeldProps) {
  const [open, setOpen] = useState(false)
  const tap = href ? () => router.push(href) : onPress
  return (
    <>
      <Pressable
        accessible={accessible ?? Boolean(tap)}
        accessibilityLabel={label}
        accessibilityHint={heading}
        accessibilityRole={tap ? 'button' : undefined}
        accessibilityState={{ expanded }}
        {...accessOf(actions)}
        onPress={tap}
        onLongPress={() => setOpen(true)}
        style={({ pressed }) => [style, tap && pressed && { backgroundColor: colors.active }]}
      >
        {children}
      </Pressable>
      {open && <Menu actions={actions} heading={heading} onClose={() => setOpen(false)} />}
    </>
  )
}

function Menu({ actions, heading, onClose }: { actions: HeldAction[]; heading?: string; onClose(): void }) {
  const { bottom } = useSafeAreaInsets()
  const [inner, setInner] = useState<HeldAction[] | null>(null)
  return (
    <Overlay style={styles.place} onClose={onClose} onBack={inner ? () => setInner(null) : onClose}>
      <ScrollView style={styles.menu} contentContainerStyle={{ paddingTop: 16, paddingHorizontal: 6, gap: 4, paddingBottom: bottom + 12 }}>
        {heading && !inner && <Label kind="footnote" muted style={styles.heading}>{heading}</Label>}
        {(inner ?? actions).map((action, index) => action.items && action.row ? (
          <View key={`${index}-${action.title}`} style={styles.row} accessibilityLabel={action.title}>
            {action.items.map((one) => !one.items && (
              <Press
                key={one.title}
                label={one.title}
                selected={one.checked}
                style={[styles.choice, one.checked && styles.chosen]}
                onPress={() => {
                  onClose()
                  one.onPress()
                }}
              >
                {one.icon ? <Icon name={one.icon} size={20} color={colors.muted} /> : <Label kind="title3">{one.title}</Label>}
              </Press>
            ))}
          </View>
        ) : (
          <Row
            key={`${index}-${action.title}`}
            role="menuitem"
            size="medium"
            icon={action.icon}
            title={action.title}
            danger={!action.items && action.destructive}
            selected={!action.items && action.checked}
            trail={action.items && <Icon name="chevronRight" size={18} color={colors.muted} />}
            onPress={() => {
              if (action.items) return setInner(action.items)
              onClose()
              action.onPress()
            }}
          />
        ))}
      </ScrollView>
    </Overlay>
  )
}

const styles = StyleSheet.create({
  place: { justifyContent: 'flex-end' },
  heading: { textAlign: 'center', fontVariant: ['tabular-nums'], paddingBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly', paddingBottom: 8 },
  choice: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chosen: { backgroundColor: colors.active },
  menu: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge, flexGrow: 0, maxHeight: '70%', borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, backgroundColor: colors.raised },
})
