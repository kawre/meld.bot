import { useState } from 'react'
import { t } from '../i18n'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Select } from '../ui/Select'

const OTHER = '\n'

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
  const [typing, setTyping] = useState(false)
  if (loading || (options.length > 0 && !typing)) {
    return (
      <Select
        label={label}
        value={value}
        disabled={loading}
        options={[
          { value: '', label: none },
          ...(value && !options.some((option) => option.value === value) ? [{ value, label: value }] : []),
          ...options,
          { value: OTHER, label: other },
        ]}
        onChange={(next) => (next === OTHER ? setTyping(true) : onChange(next))}
      />
    )
  }
  return (
    <>
      <Field above label={typeLabel} value={value} onChange={(event) => onChange(event.target.value)} autoFocus={typing} placeholder={placeholder} maxLength={maxLength} autoComplete="off" spellCheck={false} />
      {options.length > 0 && <Button kind="quiet" size="small" label={t('Pick from the list')} onPress={() => setTyping(false)} />}
    </>
  )
}
