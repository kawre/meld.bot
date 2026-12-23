import { useEffect, useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import { row } from '../../../src/design/tokens'
import { t } from '../../../src/i18n'
import { cleanName, type Group, LOOSE } from '../../../src/lib/layout'
import { colors } from '../theme'
import { Field } from '../ui/Field'
import type { HeldAction } from '../ui/held-types'
import { accessOf } from '../ui/held-types'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Faces } from './Faces'
import { Grip } from './Grip'

/** Fewer faces fit next to the pencil, bin and grip. */
const TIGHT = 3
/** The gap from the previous group is only above the name, so the header's background sits half of it lower and the name is centered. */
const GAP = 16
export const headInset = GAP / 2

type Props = {
  group: Group
  /** While moving groups, only the name and small agent faces remain of each. */
  folded: boolean
  naming: boolean
  /** The dragged agent will land here. */
  aimed: boolean
  actions: HeldAction[]
  onFold(): void
  onName(): void
  /** An empty name keeps the previous one. */
  onNamed(name: string): void
  onRemove(): void
}

/** A group header while editing: renaming, removing and the grip are all in plain sight. */
export function GroupHead({ group: { id, name, collapsed, agents }, folded, naming, aimed, actions, onFold, onName, onNamed, onRemove }: Props) {
  if (folded) {
    return (
      <View style={styles.root} pointerEvents="none">
        <Label kind="subheadline" muted numberOfLines={1} style={styles.text}>{name}</Label>
        <View style={styles.faces}><Faces agents={agents} /></View>
        <Grip />
      </View>
    )
  }
  return (
    <View style={styles.root} pointerEvents="box-none">
      {naming ? <NameField name={name} onDone={onNamed} /> : (
        <Press label={t('{name}, group', { name })} expanded={!collapsed} style={styles.name} onPress={onFold} {...accessOf(actions)}>
          <Label kind="subheadline" muted={!aimed} numberOfLines={1} style={styles.text}>{name}</Label>
          {collapsed && <Faces agents={agents} most={TIGHT} />}
          <Icon name={collapsed ? 'chevronRight' : 'chevronDown'} size={12} color={aimed ? colors.ink : colors.muted} />
        </Press>
      )}
      {!naming && id !== LOOSE && <Round kind="plain" icon="rename" label={t('Rename: {name}', { name })} style={styles.button} onPress={onName} />}
      {id !== LOOSE && <Round kind="plain" icon="remove" label={t('Remove group: {name}', { name })} style={styles.button} onPress={onRemove} />}
      <Grip />
    </View>
  )
}

function NameField({ name, onDone }: { name: string; onDone(name: string): void }) {
  const text = useRef(name)
  const done = useRef(false)
  const finish = () => {
    if (done.current) return
    done.current = true
    onDone(cleanName(text.current))
  }
  const last = useRef(finish)
  useEffect(() => {
    last.current = finish
  })
  // "Done" can end editing before the field manages to hand over its text.
  useEffect(() => () => last.current(), [])
  return (
    <Field
      bare
      autoFocus
      selectTextOnFocus
      label={t('Group name')}
      defaultValue={name}
      maxLength={32}
      autoComplete="off"
      returnKeyType="done"
      maxFontSizeMultiplier={1.4}
      style={styles.field}
      onChangeText={(next) => {
        text.current = next
      }}
      onBlur={finish}
      onSubmitEditing={finish}
    />
  )
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', minHeight: row.phone.medium, paddingLeft: 20, paddingTop: GAP },
  name: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  text: { flexShrink: 1 },
  faces: { flexGrow: 1, marginLeft: 8 },
  field: { flex: 1, minHeight: 32, paddingVertical: 0 },
  button: { marginVertical: -4 },
})
