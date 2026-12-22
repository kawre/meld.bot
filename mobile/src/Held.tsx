import { router } from 'expo-router'
import { useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { accessOf, type HeldAction, type HeldProps } from './held-types'
import { Label } from './Label'
import { colors } from './theme'

/** Android: przytrzymanie wysuwa z dołu te same polecenia. iPhone ma Held.ios.tsx. */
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
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={inner ? () => setInner(null) : onClose}>
      <Pressable accessibilityLabel="Zamknij" style={styles.shade} onPress={onClose} />
      <ScrollView style={styles.menu} contentContainerStyle={{ paddingTop: 10, paddingBottom: bottom + 10 }}>
        {(inner ?? actions).map((action, index) => (
          <Pressable
            key={`${index}-${action.title}`}
            accessibilityRole="menuitem"
            android_ripple={{ color: colors.pressed }}
            style={styles.item}
            onPress={() => {
              if (action.items) return setInner(action.items)
              onClose()
              action.onPress()
            }}
          >
            <Label style={[styles.name, !action.items && action.destructive && { color: colors.danger }]}>{action.title}</Label>
            {action.items ? <Label muted>›</Label> : action.checked && <Label>✓</Label>}
          </Pressable>
        ))}
      </ScrollView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  shade: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  menu: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '70%', borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: colors.raised },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 24, paddingVertical: 12 },
  name: { flex: 1 },
})
