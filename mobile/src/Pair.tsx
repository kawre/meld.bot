import { ActivityIndicator, ScrollView, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button } from './ui/Button'
import { openServers } from './connect/open'
import { Face } from './Face'
import { Label } from './ui/Label'
import type { Server } from './servers'
import { colors } from './theme'

type Props = {
  /** Serwer, z którym się łączymy. Null, dopóki czytamy pamięć telefonu. */
  server: Server | null
  /** Czego brakuje: kodu albo połączenia z serwerem. Null, gdy jeszcze sprawdzamy. */
  problem: 'code' | 'network' | null
  onRetry(): void
}

/** Zamiast rozmów, dopóki nie ma połączenia ani zapisanej kopii. */
export function Pair({ server, problem, onRetry }: Props) {
  const { top, bottom } = useSafeAreaInsets()
  return (
    <ScrollView
      alwaysBounceVertical={false}
      contentContainerStyle={[styles.content, { paddingTop: top + 24, paddingBottom: bottom + 24 }]}
    >
      <Face size={160} />
      {problem === null && <ActivityIndicator color={colors.muted} />}
      {problem === 'network' && (
        <>
          <Label kind="title1" style={styles.center}>Serwer nie odpowiada</Label>
          <Label muted style={styles.text}>Sprawdź, czy {server?.name} działa i czy telefon jest z nim w tej samej sieci: Wi-Fi albo Tailscale.</Label>
          <Button label="Spróbuj ponownie" onPress={onRetry} />
        </>
      )}
      {problem === 'code' && (
        <>
          <Label kind="title1" style={styles.center}>Podaj kod dostępu</Label>
          <Label muted style={styles.text}>{server?.name} nie zna tego telefonu albo ma już inny kod.</Label>
          <Button label="Połącz" onPress={() => openServers({ renew: server?.url })} />
        </>
      )}
      {server && <Button kind="quiet" label="Zmień serwer" onPress={() => openServers()} />}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  center: { textAlign: 'center' },
  text: { maxWidth: 340, marginBottom: 8, textAlign: 'center' },
})
