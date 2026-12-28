import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { remainingQuota, untilReset } from '../../src/lib/quota'
import { useMinute } from '../../src/lib/useMinute'
import { colors } from './theme'
import { fromServer, t } from '../../src/i18n'
import { getLimits, saveSettings } from '../../src/lib/api'
import { isEncrypted } from '../../src/lib/server'
import { type Account, problemOf, useAccounts } from '../../src/lib/useAccounts'
import { useDownload, useSignIn } from '../../src/lib/useSignIn'
import type { Provider, Quota, QuotaWindow, Status } from '../../src/types'
import { useConversations } from './chats'
import { Action, Group, Problem, Website } from './Panel'
import { EffortPicker } from './EffortPicker'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Label } from './ui/Label'

export function Accounts({ status }: { status: Status }) {
  const { connection } = useConversations()
  const { accounts, check } = useAccounts(status, connection)
  const [rev, setRev] = useState(status.rev)
  return <>
    {accounts.map(account => <Subscription key={account.provider.id} {...account} saved={setRev} check={() => check(account.provider.id)} />)}
    {status.providers.filter(p => !p.login).map(p => <KeyForm key={p.id} provider={p} rev={rev} saved={setRev} />)}
  </>
}

function Subscription({ provider, details, error, check, saved }: Account & { check(): void; saved(rev: number): void }) {
  const { connection, online } = useConversations()
  const { id, label, via, install, login } = provider
  const download = useDownload(id, check, connection)
  const [quota, setQuota] = useState<Quota | null>()
  useEffect(() => {
    if (!details) return
    const controller = new AbortController()
    void getLimits(id, controller.signal, connection).then(q => {
      if (!controller.signal.aborted) setQuota(q)
    }, () => { if (!controller.signal.aborted) setQuota(null) })
    return () => controller.abort()
  }, [details, id, connection])
  return <Group title={label}>
    <Label muted>{details ? [t('Connected'), fromServer(details.plan ?? '')].filter(Boolean).join(' · ') : error ? problemOf(error, provider) : t('Checking…')}</Label>
    {details && <Label>{quota === null ? t('Could not fetch the limits') : !quota ? t('Checking limits…') :
      quota.rejected || quota.fiveHour?.used === 100 || quota.weekly?.used === 100 ? t('Limit used up') :
      quota.fiveHour || quota.weekly ? t('Quota remaining') : t('No data from the provider')}</Label>}
    {details && quota?.fiveHour && <QuotaBar hours={5} value={quota.fiveHour} />}
    {details && quota?.weekly && <QuotaBar hours={168} value={quota.weekly} />}
    {details && <EffortPicker provider={provider} saved={saved} />}
    {error?.code === 'missing' && (provider.downloads ?
      <Button kind="raised" busy={download.busy} disabled={!online} label={t('Download {name}', { name: via ?? label })} onPress={download.start} />
      : install && <Website url={install} label={t('Install')} />)}
    <Problem message={download.problem} />
    {error?.code === 'setup' && (provider.signsIn ? <SignIn id={id} check={check} /> : <Label selectable>{t('Run in a terminal:')} {login}</Label>)}
    {(details || error) && <Button kind="quiet" icon="retry" disabled={!online} label={t('Check again')} onPress={check} />}
  </Group>
}

function QuotaBar({ hours, value }: { hours: 5 | 168; value: QuotaWindow }) {
  const { remaining, timeLeft, minutesLeft } = remainingQuota(value, hours, useMinute())
  if (remaining === undefined) return null
  return <View style={{ gap: 7 }}>
    <Label>{hours === 5 ? t('5 h') : t('Week')} · {remaining}%</Label>
    <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.edge }}>
      <View style={{ height: 6, borderRadius: 3, width: `${remaining}%`, backgroundColor: colors.meter }} />
      {timeLeft !== undefined && <View style={{ position: 'absolute', top: -3, left: `${timeLeft}%`, marginLeft: -1, height: 12, width: 2, backgroundColor: colors.ink }} />}
    </View>
    {minutesLeft !== undefined && <Label muted kind="footnote">{t('Resets in {time}', { time: untilReset(minutesLeft) })}</Label>}
  </View>
}

function SignIn({ id, check }: { id: string; check(): void }) {
  const { connection } = useConversations()
  const sign = useSignIn(id, check, connection)
  return <>
    <Problem message={sign.problem} />
    {!sign.page ? <Button label={t('Sign in')} busy={sign.busy} onPress={sign.start} /> : <>
      <Website url={sign.page.url} label={t('Open the sign-in page')} />
      {sign.page.code ? <Label selectable>{t('where you enter the code')} {sign.page.code}</Label> : <>
        <Field above code label={t('Code from the sign-in page')} value={sign.code} onChangeText={sign.setCode} />
        <Button label={t('Done')} busy={sign.busy} disabled={!sign.code.trim()} onPress={sign.enter} />
      </>}
    </>}
  </>
}

function KeyForm({ provider, rev, saved }: { provider: Provider; rev: number; saved(rev: number): void }) {
  const { connection, setStatus, online } = useConversations()
  const [values, set] = useState<Record<string, string>>({})
  const [seen, start] = useState<number>()
  if (!isEncrypted(connection.origin)) return <Problem message={t('Use HTTPS or Tailscale to send secrets.')} />
  return <Group title={t('{name} with an API key', { name: provider.label })}>
    {provider.fields.map(f => <Field key={f.name} code above label={fromServer(f.label)} secureTextEntry={f.type === 'secret'}
      placeholder={f.type === 'secret' && f.filled ? t('Saved. Enter a new one to change it') : f.placeholder}
      value={values[f.name] ?? f.value} onChangeText={text => {
        start(seen ?? rev)
        set({ ...values, [f.name]: text })
      }} />)}
    <Action label={t('Save')} disabled={!online || seen === undefined} work={async () => {
      const fields = Object.fromEntries(provider.fields.map(f => [f.name, values[f.name] ?? f.value]))
      const next = await saveSettings(provider.id, fields, seen ?? rev, connection)
      setStatus(next)
      saved(next.rev)
      start(undefined)
      set({})
    }} />
  </Group>
}
