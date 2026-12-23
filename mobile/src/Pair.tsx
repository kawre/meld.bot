import { useState } from 'react'
import { ActivityIndicator, StyleSheet } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button } from './Button'
import { HERE } from './cache'
import { openServers } from './connect/open'
import { Face } from './Face'
import { Field } from './Field'
import { Label } from './Label'
import type { Server } from './servers'
import { colors } from './theme'

type Props = {
  /** Serwer, z którym się łączymy. Null, dopóki czytamy pamięć telefonu. */
  server: Server | null
  /** Czego brakuje: kodu albo połączenia z serwerem. Null, gdy jeszcze sprawdzamy. */
  problem: 'code' | 'network' | null
  onCode(code: string): void
  onRetry(): void
}

/** Zamiast rozmów, dopóki nie ma połączenia ani zapisanej kopii. */
export function Pair({ server, problem, onCode, onRetry }: Props) {
  const [code, setCode] = useState('')
  // Drugi raz ten sam ekran znaczy, że wpisany kod nie pasuje.
  const [tried, setTried] = useState(false)
  const { top, bottom } = useSafeAreaInsets()
  const isComputer = server?.id === HERE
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
      <Face size={160} />
      {problem === null && <ActivityIndicator color={colors.muted} />}
      {problem === 'network' && (
        <>
          <Label kind="title1" style={styles.center}>{isComputer ? 'Nie widzę Twojego komputera' : 'Serwer nie odpowiada'}</Label>
          <Label muted style={styles.text}>
            {isComputer
              ? 'Uruchom na nim „npm run phone” i połącz telefon z tą samą siecią Wi-Fi.'
              : `Sprawdź, czy ${server?.name} działa, a jeśli jest w sieci Tailscale, włącz ją też na telefonie.`}
          </Label>
          <Button label="Spróbuj ponownie" onPress={onRetry} />
        </>
      )}
      {problem === 'code' && isComputer && (
        <>
          <Label kind="title1" style={styles.center}>Połącz z komputerem</Label>
          <Label muted style={[styles.text, tried && styles.wrong]} accessibilityLiveRegion="polite">
            {tried ? 'Ten kod nie pasuje. Sprawdź go pod kodem QR i przepisz jeszcze raz.' : 'Przepisz kod, który widać pod kodem QR.'}
          </Label>
          <Field label="Kod parowania" placeholder="abcd-efgh-jkmn-pqrs" value={code} onChangeText={setCode} onSubmitEditing={submit} />
          <Button label="Połącz" disabled={!code.trim()} onPress={submit} />
        </>
      )}
      {problem === 'code' && !isComputer && (
        <>
          <Label kind="title1" style={styles.center}>Podaj kod dostępu</Label>
          <Label muted style={styles.text}>{server?.name} nie przyjmuje już zapisanego kodu.</Label>
          <Button label="Połącz" onPress={() => openServers({ renew: server?.url })} />
        </>
      )}
      {server && <Button quiet label="Zmień serwer" onPress={() => openServers()} />}
    </KeyboardAwareScrollView>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  center: { textAlign: 'center' },
  text: { maxWidth: 340, marginBottom: 8, textAlign: 'center' },
  wrong: { color: colors.error },
})
