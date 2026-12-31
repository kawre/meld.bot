import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { t } from '../../src/i18n'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import { Field } from './ui/Field'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Overlay } from './ui/Overlay'
import { Row } from './ui/Row'

type Props = {
  label: string
  typeLabel: string
  value: string
  options: { value: string; label: string }[]
  none: string
  other: string
  loading?: boolean
  placeholder?: string
  maxLength: number
  onChange(value: string): void
}

export function PickOrType({ label, typeLabel, value, options, none, other, loading = false, placeholder, maxLength, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [typing, setTyping] = useState(false)
  if (!loading && (options.length === 0 || typing)) {
    return <>
      <Field above code label={typeLabel} placeholder={placeholder} maxLength={maxLength} value={value} onChangeText={onChange} autoFocus={typing} />
      {options.length > 0 && <Button kind="soft" size="medium" label={t('Pick from the list')} onPress={() => setTyping(false)} />}
    </>
  }
  const all = [{ value: '', label: none }, ...options]
  const name = all.find((option) => option.value === value)?.label ?? value
  const pick = (next: string) => {
    onChange(next)
    setOpen(false)
  }
  return <>
    <Label kind="subheadline" muted>{label}</Label>
    <Card>
      <Row size="medium" label={`${label}: ${name}`} title={name} disabled={loading} trail={<Icon name="chevronDown" size={16} color={colors.muted} />} onPress={() => setOpen(true)} />
    </Card>
    {open && <Overlay style={{ justifyContent: 'center', padding: 24 }} onClose={() => setOpen(false)}>
      <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>
        <Card divided>
          <View style={{ padding: 16 }}><Label kind="headline" accessibilityRole="header">{label}</Label></View>
          {all.map((option) => <Row key={option.value} size="medium" title={option.label} selected={option.value === value} onPress={() => pick(option.value)} />)}
          <Row size="medium" title={other} onPress={() => {
            setOpen(false)
            setTyping(true)
          }} />
        </Card>
      </ScrollView>
    </Overlay>}
  </>
}
