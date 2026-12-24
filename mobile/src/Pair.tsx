import { ActivityIndicator, ScrollView, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '../../src/i18n'
import { Button } from './ui/Button'
import { openServers } from './connect/open'
import { Face } from './Face'
import { Label } from './ui/Label'
import type { Server } from './servers'
import { colors } from './theme'

type Props = {
  /** The server we are connecting to. Null while the phone's storage is being read. */
  server: Server | null
  /** What is missing: the code or a connection to the server. Null while still checking. */
  problem: 'code' | 'network' | 'blocked' | null
  onRetry(): void
}

/** Shown instead of chats while there is neither a connection nor a saved copy. */
export function Pair({ server, problem, onRetry }: Props) {
  const { top, bottom } = useSafeAreaInsets()
  return (
    <ScrollView
      alwaysBounceVertical={false}
      contentContainerStyle={[styles.content, { paddingTop: top + 24, paddingBottom: bottom + 24 }]}
    >
      <Face size={160} />
      {problem === null && <ActivityIndicator color={colors.muted} />}
      {problem === 'blocked' && <Label kind="title1" style={styles.center}>{t('This device is blocked on this server.')}</Label>}
      {problem === 'network' && (
        <>
          <Label kind="title1" style={styles.center}>{t('The server is not responding')}</Label>
          <Label muted style={styles.text}>{t('Check that {name} is running and that the phone is on the same network: Wi-Fi or Tailscale.', { name: server?.name ?? '' })}</Label>
          <Button label={t('Try again')} onPress={onRetry} />
        </>
      )}
      {problem === 'code' && (
        <>
          <Label kind="title1" style={styles.center}>{t('Enter the access code')}</Label>
          <Label muted style={styles.text}>{t('{name} does not know this phone or has a different code now.', { name: server?.name ?? '' })}</Label>
          <Button label={t('Connect')} onPress={() => openServers({ renew: server?.url })} />
        </>
      )}
      {server && <Button kind="quiet" label={t('Change server')} onPress={() => openServers()} />}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  center: { textAlign: 'center' },
  text: { maxWidth: 340, marginBottom: 8, textAlign: 'center' },
})
