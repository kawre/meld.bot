import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { Face } from './Face'
import { colors, fonts } from './theme'

type Props = {
  /** Czego brakuje: kodu albo połączenia z komputerem. Null, gdy jeszcze sprawdzamy. */
  problem: 'code' | 'network' | null
  onCode(code: string): void
  onRetry(): void
}

export function Pair({ problem, onCode, onRetry }: Props) {
  const [code, setCode] = useState('')
  const submit = () => {
    const clean = code.trim().toLowerCase()
    if (clean) onCode(clean)
  }
  return (
    <View style={styles.root}>
      <Face size={170} live />
      {problem === null && <ActivityIndicator color={colors.muted} />}
      {problem === 'network' && (
        <>
          <Text style={styles.title}>Nie widzę Twojego komputera</Text>
          <Text style={styles.text}>Uruchom na nim „npm run phone” i połącz telefon z tą samą siecią Wi-Fi.</Text>
          <Button label="Spróbuj ponownie" onPress={onRetry} />
        </>
      )}
      {problem === 'code' && (
        <>
          <Text style={styles.title}>Połącz z komputerem</Text>
          <Text style={styles.text}>Przepisz kod, który widać pod kodem QR.</Text>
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
            accessibilityLabel="Kod parowania"
            style={styles.input}
          />
          <Button label="Połącz" onPress={submit} />
        </>
      )}
    </View>
  )
}

function Button({ label, onPress }: { label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 28 },
  title: { color: colors.ink, fontFamily: fonts.bold, fontSize: 22, textAlign: 'center' },
  text: { maxWidth: 320, color: colors.muted, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  input: { alignSelf: 'stretch', height: 52, borderRadius: 26, borderWidth: 1, borderColor: colors.edge, backgroundColor: colors.raised, color: colors.ink, fontFamily: fonts.medium, fontSize: 18, textAlign: 'center' },
  button: { height: 48, justifyContent: 'center', paddingHorizontal: 26, borderRadius: 24, backgroundColor: colors.ink },
  buttonText: { color: colors.paper, fontFamily: fonts.bold, fontSize: 16 },
})
