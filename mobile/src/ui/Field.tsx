import { type ComponentRef, type Ref, useState } from 'react'
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native'
import type { FieldProps } from '../../../src/design/contract'
import { control, radius, side } from '../../../src/design/tokens'
import { colors, scheme, type } from '../theme'
import { Label } from './Label'

export type FieldHandle = ComponentRef<typeof TextInput>
type Props = FieldProps & Omit<TextInputProps, 'accessibilityLabel'> & {
  ref?: Ref<FieldHandle>
  /** An address or a code: the system corrects nothing in it. */
  code?: boolean
  /** The name shows above the field. */
  above?: boolean
}

const exact = { autoCapitalize: 'none', autoCorrect: false, autoComplete: 'off', spellCheck: false, returnKeyType: 'go', enablesReturnKeyAutomatically: true } as const

export function Field({ label, bare, code, above, multiline, style, onFocus, onBlur, ...rest }: Props) {
  const [focused, setFocused] = useState(false)
  const input = (
    <TextInput
      placeholderTextColor={colors.muted}
      selectionColor={colors.tint}
      onFocus={event => {
        if (!bare) setFocused(true)
        onFocus?.(event)
      }}
      onBlur={event => {
        if (!bare) setFocused(false)
        onBlur?.(event)
      }}
      keyboardAppearance={scheme}
      clearButtonMode={bare || multiline ? undefined : 'while-editing'}
      accessibilityLabel={label}
      multiline={multiline}
      style={[styles.text, !bare && styles.box, !bare && multiline && styles.area, style, focused && styles.focused]}
      {...(code && exact)}
      {...rest}
    />
  )
  return above ? <View style={styles.group}><Label kind="subheadline" muted>{label}</Label>{input}</View> : input
}

const styles = StyleSheet.create({
  text: { color: colors.ink, fontSize: type.body.fontSize },
  box: { alignSelf: 'stretch', minHeight: control.large, paddingHorizontal: side, borderRadius: radius.medium, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge, backgroundColor: colors.raised },
  focused: { borderColor: colors.tint },
  area: { minHeight: 110, paddingVertical: 12, textAlignVertical: 'top' },
  group: { alignSelf: 'stretch', gap: 6 },
})
