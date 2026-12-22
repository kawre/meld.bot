import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, TextInput } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Face } from './Face'
import { Label } from './Label'
import { colors, type } from './theme'

type Props = {
  /** Czego brakuje: kodu albo połączenia z komputerem. Null, gdy jeszcze sprawdzamy. */
  problem: 'code' | 'network' | null
  onCode(code: string): void
  onRetry(): void
}

export function Pair({ problem, onCode, onRetry }: Props) {
  const [code, setCode] = useState('')
  // Drugi raz ten sam ekran znaczy, że wpisany kod nie pasuje.
  const [tried, setTried] = useState(false)
  const { top, bottom } = useSafeAreaInsets()
  const submit = () => {
    const clean = code.trim().toLowerCase()
    if (!clean) return
    setTried(true)
    onCode(clean)
  }
  return (
    <KeyboardAwareScrollView
      bottomOffset={90}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      alwaysBounceVertical={false}
      contentContainerStyle={[styles.content, { paddingTop: top + 24, paddingBottom: bottom + 24 }]}
    >
      <Face size={160} live />
      {problem === null && <ActivityIndicator color={colors.muted} />}
      {problem === 'network' && (
        <>
          <Label kind="title1" style={styles.center}>Nie widzę Twojego komputera</Label>
          <Label muted style={styles.text}>Uruchom na nim „npm run phone” i połącz telefon z tą samą siecią Wi-Fi.</Label>
          <Button label="Spróbuj ponownie" onPress={onRetry} />
        </>
      )}
      {problem === 'code' && (
        <>
          <Label kind="title1" style={styles.center}>Połącz z komputerem</Label>
          <Label muted style={[styles.text, tried && styles.wrong]} accessibilityLiveRegion="polite">
            {tried ? 'Ten kod nie pasuje. Sprawdź go pod kodem QR i przepisz jeszcze raz.' : 'Przepisz kod, który widać pod kodem QR.'}
          </Label>
          <TextInput
            value={code}
            onChangeText={setCode}
            onSubmitEditing={submit}
            placeholder="abcd-efgh-jkmn-pqrs"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            keyboardAppearance="dark"
            returnKeyType="go"
            enablesReturnKeyAutomatically
            clearButtonMode="while-editing"
            accessibilityLabel="Kod parowania"
            style={styles.input}
          />
          <Button label="Połącz" disabled={!code.trim()} onPress={submit} />
        </>
      )}
    </KeyboardAwareScrollView>
  )
}

function Button({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dimmed]}
      onPress={onPress}
    >
      <Label kind="headline" style={styles.buttonText}>{label}</Label>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  center: { textAlign: 'center' },
  text: { maxWidth: 340, marginBottom: 8, textAlign: 'center' },
  wrong: { color: colors.error },
  input: { alignSelf: 'stretch', minHeight: 50, paddingHorizontal: 16, borderRadius: 14, borderCurve: 'continuous', backgroundColor: colors.raised, color: colors.ink, fontSize: type.body.fontSize },
  button: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', minHeight: 50, paddingHorizontal: 24, borderRadius: 25, backgroundColor: colors.ink },
  dimmed: { opacity: 0.4 },
  buttonText: { color: colors.paper },
})
