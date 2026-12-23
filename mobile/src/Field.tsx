import { StyleSheet, TextInput, type TextInputProps } from 'react-native'
import { colors, type } from './theme'

/** Pole na adres albo kod: system niczego w nim nie poprawia. */
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      selectionColor={colors.ink}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="off"
      spellCheck={false}
      keyboardAppearance="dark"
      returnKeyType="go"
      enablesReturnKeyAutomatically
      clearButtonMode="while-editing"
      accessibilityLabel={label}
      style={styles.input}
      {...props}
    />
  )
}

const styles = StyleSheet.create({
  input: { alignSelf: 'stretch', minHeight: 50, paddingHorizontal: 16, borderRadius: 14, borderCurve: 'continuous', backgroundColor: colors.raised, color: colors.ink, fontSize: type.body.fontSize },
})
