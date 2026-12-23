import { useEffect, useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { row } from '../../../src/design/tokens'
import { cleanName, type Group } from '../../../src/lib/layout'
import { Face } from '../Face'
import { colors } from '../theme'
import { Field } from '../ui/Field'
import type { HeldAction } from '../ui/held-types'
import { accessOf } from '../ui/held-types'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Grip } from './Grip'

/** Tyle twarzy mieści się obok nazwy; resztę mówi liczba. */
const FACES = 5
const appear = FadeIn.duration(180)

type Props = {
  group: Group
  /** Przy przesuwaniu grup z każdej zostaje sama nazwa i małe twarze jej agentów. */
  folded: boolean
  naming: boolean
  /** Tu wyląduje przeciągany agent. */
  aimed: boolean
  actions: HeldAction[]
  onFold(): void
  onName(): void
  /** Pusta nazwa zostawia poprzednią. */
  onNamed(name: string): void
  onRemove(): void
}

/** Nagłówek grupy podczas edycji: zmiana nazwy, usuwanie i uchwyt są od razu na wierzchu. */
export function GroupHead({ group: { name, collapsed, agents }, folded, naming, aimed, actions, onFold, onName, onNamed, onRemove }: Props) {
  if (folded) {
    return (
      <View style={styles.root} pointerEvents="none">
        <Label kind="subheadline" muted numberOfLines={1} style={styles.text}>{name}</Label>
        <Animated.View entering={appear} style={styles.faces}>
          {agents.slice(0, FACES).map((id) => <Face key={id} agent={id} size={24} variant="flat" />)}
          {agents.length > FACES && <Label kind="subheadline" muted>+{agents.length - FACES}</Label>}
        </Animated.View>
        <Grip />
      </View>
    )
  }
  return (
    <View style={styles.root} pointerEvents="box-none">
      {naming ? <NameField name={name} onDone={onNamed} /> : (
        <Press label={`${name}, grupa`} expanded={!collapsed} style={styles.name} onPress={onFold} {...accessOf(actions)}>
          <Label kind="subheadline" muted={!aimed} numberOfLines={1} style={styles.text}>{name}</Label>
          <Icon name={collapsed ? 'chevronRight' : 'chevronDown'} size={12} color={aimed ? colors.ink : colors.muted} />
        </Press>
      )}
      {!naming && <Round kind="plain" icon="rename" label={`Zmień nazwę: ${name}`} style={styles.button} onPress={onName} />}
      <Round kind="plain" icon="remove" label={`Usuń grupę: ${name}`} style={styles.button} onPress={onRemove} />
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
  // „Gotowe” może zamknąć edycję, zanim pole zdąży oddać tekst.
  useEffect(() => () => last.current(), [])
  return (
    <Field
      bare
      autoFocus
      selectTextOnFocus
      label="Nazwa grupy"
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
  root: { flexDirection: 'row', alignItems: 'center', minHeight: row.phone.medium, paddingLeft: 20, paddingTop: 16 },
  name: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  text: { flexShrink: 1 },
  faces: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 10 },
  field: { flex: 1, minHeight: 32, paddingVertical: 0 },
  button: { marginVertical: -4 },
})
