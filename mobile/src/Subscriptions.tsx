import { AppState, StyleSheet, View } from 'react-native'
import { fade, side } from '../../src/design/tokens'
import { fromServer, t } from '../../src/i18n'
import { exhausted, remainingQuota, untilReset } from '../../src/lib/quota'
import { useAccounts } from '../../src/lib/useAccounts'
import { type LimitState, type Sight, useLimits } from '../../src/lib/useLimits'
import { useMinute } from '../../src/lib/useMinute'
import type { QuotaWindow, Status } from '../../src/types'
import { useConversations } from './chats'
import { Group } from './Panel'
import { colors } from './theme'
import { Card } from './ui/Card'
import { Label } from './ui/Label'
import { Round } from './ui/Round'

export const appSight: Sight = {
  hidden: () => AppState.currentState === 'background',
  watch: (changed) => {
    const listener = AppState.addEventListener('change', changed)
    return () => listener.remove()
  },
}

export function Subscriptions({ status }: { status: Status }) {
  const { connection } = useConversations()
  const { accounts } = useAccounts(status, connection)
  const connected = accounts.filter(({ details }) => details)
  const { limits, refresh } = useLimits(connected.map(({ provider }) => provider.id), connection, appSight)
  const checking = accounts.some(({ details, error }) => !details && !error)
  if (!connected.length && !checking) return null
  return (
    <Group title={t('Subscriptions')}>
      <Label kind="subheadline" muted>{connected.length ? t('Quota remaining') : t('Checking limits…')}</Label>
      {connected.length > 0 && (
        <Card divided>
          {connected.map(({ provider: { id, label }, details }) => (
            <View key={id} style={styles.account}>
              <View style={styles.name}>
                <Label numberOfLines={2} style={styles.title}>
                  {label} <Label kind="subheadline" muted>{fromServer(details?.plan ?? '')}</Label>
                </Label>
                <Round kind="plain" size="medium" icon="retry" label={t('Refresh limits · {name}', { name: label })} busy={limits[id]?.busy} onPress={() => void refresh(id)} />
              </View>
              <Limits quota={limits[id]?.quota} />
            </View>
          ))}
        </Card>
      )}
      {connected.length > 0 && <Label kind="footnote" muted>{t('The mark shows how much time is left')}</Label>}
    </Group>
  )
}

export function Limits({ quota }: { quota: LimitState }) {
  const full = exhausted(quota)
  const known = quota === undefined || quota?.fiveHour || quota?.weekly
  const note = quota === null ? t('Could not fetch the limits') : !quota ? t('Checking limits…')
    : full ? t('Limit used up') : known ? '' : t('No data from the provider')
  return (
    <View style={styles.limits}>
      {note ? <Label kind="subheadline" muted={!full} style={full && styles.spent}>{note}</Label> : null}
      {known ? <>
        <QuotaBar hours={5} value={quota?.fiveHour} />
        <QuotaBar hours={168} value={quota?.weekly} />
      </> : null}
    </View>
  )
}

function QuotaBar({ hours, value }: { hours: 5 | 168; value?: QuotaWindow }) {
  const { remaining, timeLeft, minutesLeft } = remainingQuota(value, hours, useMinute())
  const empty = remaining === 0
  return (
    <View accessible style={styles.quota}>
      <View style={styles.figures}>
        <Label kind="subheadline" style={styles.window}>{hours === 5 ? t('5 h') : t('Week')}</Label>
        <Label kind="footnote" muted style={styles.reset}>{minutesLeft !== undefined ? t('Resets in {time}', { time: untilReset(minutesLeft) }) : ''}</Label>
        <Label kind="headline" muted={remaining === undefined} style={[styles.percent, empty && styles.spent]}>{remaining === undefined ? '—' : `${remaining}%`}</Label>
      </View>
      <View style={styles.track}>
        {remaining !== undefined && timeLeft !== undefined && timeLeft > remaining && <View style={[styles.fill, { width: `${timeLeft}%`, backgroundColor: empty ? colors.danger : fade(colors.accent, 0.8) }]} />}
        {remaining !== undefined && <View style={[styles.fill, styles.left, { width: `${remaining}%` }]} />}
        {timeLeft !== undefined && <View style={[styles.mark, { left: `${timeLeft}%` }]} />}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  account: { gap: 6, paddingHorizontal: side, paddingTop: 10, paddingBottom: 16 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontWeight: '600' },
  limits: { gap: 14 },
  quota: { gap: 8 },
  figures: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  window: { fontWeight: '500' },
  reset: { flex: 1, fontVariant: ['tabular-nums'] },
  percent: { fontVariant: ['tabular-nums'] },
  spent: { color: colors.danger },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.edge },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 4 },
  left: { backgroundColor: colors.meter },
  mark: { position: 'absolute', top: -5, width: 6, height: 18, marginLeft: -3, borderRadius: 3, borderWidth: 2, borderColor: colors.raised, backgroundColor: colors.ink },
})
