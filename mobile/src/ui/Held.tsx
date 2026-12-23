import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius } from '../../../src/design/tokens'
import { colors } from '../theme'
import { accessOf, type HeldAction, type HeldProps } from './held-types'
import { Icon } from './Icon'
import { Overlay } from './Overlay'
import { Row } from './Row'

/** Android: a long press slides the same actions up from the bottom. iPhone has Held.ios.tsx. */
export function Held({ actions, href, onPress, style, label, accessible, expanded, children }: HeldProps) {
  const [open, setOpen] = useState(false)
  const tap = href ? () => router.push(href) : onPress
  return (
    <>
      <Pressable
        accessible={accessible ?? Boolean(tap)}
        accessibilityLabel={label}
        accessibilityRole={tap ? 'button' : undefined}
        accessibilityState={{ expanded }}
        {...accessOf(actions)}
        onPress={tap}
        onLongPress={() => setOpen(true)}
        style={({ pressed }) => [style, tap && pressed && { backgroundColor: colors.active }]}
      >
        {children}
      </Pressable>
      {open && <Menu actions={actions} onClose={() => setOpen(false)} />}
    </>
  )
}

function Menu({ actions, onClose }: { actions: HeldAction[]; onClose(): void }) {
  const { bottom } = useSafeAreaInsets()
  const [inner, setInner] = useState<HeldAction[] | null>(null)
  return (
    <Overlay style={styles.place} onClose={onClose} onBack={inner ? () => setInner(null) : onClose}>
      <ScrollView style={styles.menu} contentContainerStyle={{ paddingTop: 10, paddingBottom: bottom + 10 }}>
        {(inner ?? actions).map((action, index) => (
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
  menu: { flexGrow: 0, maxHeight: '70%', borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, backgroundColor: colors.raised },
})
