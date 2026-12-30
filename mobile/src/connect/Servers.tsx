import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { type Ref, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react'
import { ActivityIndicator, Alert, Keyboard, Linking, Modal, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fromServer, t } from '../../../src/i18n'
import { CODE_COMMAND } from '../../../src/lib/server'
import { useAddressCheck } from '../../../src/lib/useAddressCheck'
import { Bar } from '../ui/Bar'
import { Card } from '../ui/Card'
import { Button } from '../ui/Button'
import { servers, session } from '../connection'
import { ask } from '../ask'
import { Face } from '../Face'
import { Field, type FieldHandle } from '../ui/Field'
import { haptics } from '../haptics'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { forget } from '../push'
import { Round } from '../ui/Round'
import { type Found, type Server, titleOf } from '../servers'
import { colors, isIOS } from '../theme'
import { side } from '../../../src/design/tokens'
import { Row } from '../ui/Row'
import { onOpenServers, type Reason } from './open'
import { askCamera, Scanner } from './Scanner'

/** A sheet with servers for when there is no connection, and so no "Servers" tab either. */
export function ServersHost() {
  const still = useReducedMotion()
  const [open, setOpen] = useState(false)
  // The opening number: the sheet always starts from the beginning and does not vanish before the closing animation ends.
  const [visit, setVisit] = useState<{ count: number; reason: Reason }>({ count: 0, reason: {} })
  useEffect(() => onOpenServers((reason) => {
    setVisit(({ count }) => ({ count: count + 1, reason }))
    setOpen(true)
  }), [])
  const { top } = useSafeAreaInsets()
  const flow = useRef<FlowHandle>(null)
  const close = () => setOpen(false)
  return (
    <Modal
      visible={open}
      animationType={still ? 'none' : 'slide'}
      presentationStyle="pageSheet"
      allowSwipeDismissal
      statusBarTranslucent
      navigationBarTranslucent
      // On iPhone this is dragging the sheet down, on Android the back button.
      onRequestClose={() => {
        if (isIOS || !flow.current?.back()) close()
      }}
    >
      <View style={styles.sheet}>
        <ServersFlow
          key={visit.count}
          ref={flow}
          top={isIOS ? 16 : top + 8}
          renew={open ? visit.reason.renew : undefined}
          add={visit.reason.add}
          onClose={close}
          onLeave={close}
        />
      </View>
    </Modal>
  )
}

/** `full`: next to the address there is also a code field, because both came from the QR code. */
type Step = { name: 'list' } | { name: 'address'; full?: boolean } | { name: 'code'; server: Found } | { name: 'scan'; from: Step }

/** Goes back a step; false when already at the list. */
export type FlowHandle = { back(): boolean }

type FlowProps = {
  ref?: Ref<FlowHandle>
  /** Distance from the top of the screen. */
  top: number
  renew?: string
  add?: boolean
  /** Only in the sheet; a tab cannot be closed. */
  onClose?(): void
  /** Another server is about to open. */
  onLeave(): void
  onDevices?(): void
}

/** The same steps as on the computer: list → address and code from a QR code, or the address and, once the connection is checked, the code → opening. */
export function ServersFlow({ ref, top, renew, add, onClose, onLeave, onDevices }: FlowProps) {
  const still = useReducedMotion()
  const list = useSyncExternalStore(servers.subscribe, servers.all)
  const [step, setStep] = useState<Step>(renew || add ? { name: 'address' } : { name: 'list' })
  const [address, setAddress] = useState(renew ?? '')
  const [code, setCode] = useState('')
  const codeField = useRef<FieldHandle>(null)
  const [busy, setBusy] = useState(false)
  const [switching, setSwitching] = useState<string>()
  const [error, setError] = useState('')
  /** Camera permission can now be granted only in the phone's settings. */
  const [blocked, setBlocked] = useState(false)
  const { bottom } = useSafeAreaInsets()
  const target = useAddressCheck(address, step.name === 'address' && !busy, servers.check, (server) => server.code && setCode(server.code))

  async function run(job: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await job()
    } catch (reason) {
      haptics.failed()
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function go(next: Step) {
    setError('')
    setBlocked(false)
    if (next.name === 'address' && !next.full && step.name !== 'scan') setCode('')
    setStep(next)
  }
  function finish() {
    haptics.finished()
    onLeave()
    void session.open()
  }

  const check = (text: string, known = '') =>
    run(async () => {
      const server = await servers.check(text)
      const code = server.code || known
      if (server.open || code) {
        await servers.connect(server.url, server.open ? '' : code)
        return finish()
      }
      setCode('')
      setStep({ name: 'code', server })
    })
  // The open server rejected the saved code: ask for a new one right away.
  useEffect(() => {
    if (renew) void check(renew)
  }, [renew])

  /** The camera turns off right away: the data from the QR code shows in the fields, and the connection is checked there. */
  function scan(text: string) {
    let found
    try {
      found = servers.scan(text)
    } catch (reason) {
      haptics.failed()
      return setError((reason as Error).message)
    }
    setAddress(found.url)
    setCode(found.code)
    go({ name: 'address', full: true })
    void check(found.url, found.code)
  }
  function changeCode(text: string) {
    setCode(text)
    setError('')
  }
  function submit({ url }: Found) {
    const text = code.trim()
    if (!text) return
    // Someone may paste the whole link behind the QR code here.
    if (/^https?:\/\//i.test(text)) return scan(text)
    void run(async () => {
      await servers.connect(url, text)
      finish()
    })
  }
  function submitAddress() {
    if (!target.server) return target.retry()
    const text = target.server.open ? '' : code.trim()
    if (/^https?:\/\//i.test(text)) return scan(text)
    if (!text && !target.server.open) return codeField.current?.focus()
    const { url } = target.server
    void run(async () => {
      await servers.connect(url, text)
      finish()
    })
  }
  async function openScanner() {
    Keyboard.dismiss()
    const { granted, blocked } = await askCamera()
    if (granted) return go({ name: 'scan', from: step })
    setBlocked(blocked)
    setError(blocked ? t('The phone does not allow using the camera. Turn it on for Expo Go in the settings or enter the details by hand.') : t('Without camera access, enter the details by hand.'))
  }
  function pick({ id }: Server) {
    if (busy) return
    void run(async () => {
      setSwitching(id)
      try {
        await servers.pick(id)
        finish()
      } finally {
        setSwitching(undefined)
      }
    })
  }
  function askName(server: Server) {
    ask({
      title: t('Rename server'),
      note: t('Only this phone shows this name. Leave the field empty to bring back the original one.'),
      action: t('Save'),
      value: titleOf(server),
      empty: true,
      onAnswer: (text) => void servers.label(server.id, text),
    })
  }
  function askRemove(server: Server) {
    const { id } = server
    const isOpen = id === servers.current()?.id
    const next = list.find((one) => one.id !== id)
    const after = next ? t('This server is open now. Meldbot will switch to {name}.', { name: titleOf(next) }) : t('This is the only server, so you will need to connect to one again.')
    const effects = t('The access code and the copy of chats will be removed from the phone, including messages that have not arrived yet. The chats will stay on the server.')
    Alert.alert(t('Remove the server from the list?'), [titleOf(server), effects, isOpen && after].filter(Boolean).join('\n\n'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Delete'),
        style: 'destructive',
        onPress: () => void run(async () => {
          await forget([server])
          if (isOpen) onLeave()
          await session.remove(id)
        }),
      },
    ])
  }

  const current = servers.current()?.id
  const needsCode = target.server ? !target.server.open : step.name === 'address' && step.full && !!code
  const back = step.name === 'list' ? null : (): void => go(step.name === 'scan' ? step.from : step.name === 'code' ? { name: 'address' } : { name: 'list' })
  useImperativeHandle(ref, () => ({
    back() {
      back?.()
      return back !== null
    },
  }))
  /** Where to return from the scanner to type in the details. */
  const byHand: Step = step.name === 'scan' && step.from.name !== 'list' ? step.from : { name: 'address' }
  const problem = error !== '' && <Label kind="subheadline" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{fromServer(error)}</Label>
  const settings = blocked && <Button kind="quiet" label={t('Open settings')} onPress={() => void Linking.openSettings()} />

  return (
    <View style={[styles.flow, { paddingTop: top }]}>
      <View style={[styles.bar, onClose && styles.modalBar]}>
        <Bar
          title={back || onClose ? undefined : t('Servers')}
          left={back && <Round icon="back" label={t('Back to the previous step')} onPress={back} />}
          right={
            onClose ? <Round icon="close" label={t('Close')} onPress={onClose} />
            : !back && <Round icon="add" label={t('Connect to another server')} disabled={busy} onPress={() => go({ name: 'address' })} />
          }
        />
      </View>
      <ScrollView
        style={styles.scroll}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}
      >
        <Animated.View key={step.name} entering={still ? undefined : FadeIn.duration(180)} style={styles.step}>
          {step.name === 'list' && (
            <>
              {onClose && <Label kind="title1" accessibilityRole="header" style={styles.left}>{t('Servers')}</Label>}
              {list.length > 0 && <Card divided>
                {list.map(server => (
                  <ServerRow
                    key={server.id}
                    server={server}
                    busy={busy}
                    switching={server.id === switching}
                    current={server.id === current}
                    onPick={server.id === current ? onClose : () => pick(server)}
                    onRename={() => askName(server)}
                    onRemove={() => askRemove(server)}
                  />
                ))}
              </Card>}
              {problem}
              <Label kind="subheadline" muted style={styles.left}>{t('The phone connects to a Meldbot that is already running somewhere. Each server has its own chats and memory.')}</Label>
              {!onClose && <Card divided>
                {onDevices && <Row icon="qr" title={t('Devices')} disabled={busy} trail={<Icon name="chevronRight" size={16} color={colors.muted} />} onPress={onDevices} />}
                <Row icon="tool" title={t('Settings')} disabled={busy} trail={<Icon name="chevronRight" size={16} color={colors.muted} />} onPress={() => router.push('/settings')} />
              </Card>}
              {/* In the tab, the button at the top does this. */}
              {onClose && <Button disabled={busy} icon="add" label={t('Connect to another server')} onPress={() => go({ name: 'address' })} />}
            </>
          )}
          {step.name === 'address' && (
            <>
              <Face size={96} />
              <Label kind="title1" accessibilityRole="header" style={styles.center}>{t('Connect to a server')}</Label>
              {!step.full && <Label kind="subheadline" muted style={styles.center}>{t('The QR code holds the address and access code, so there is nothing to type.')}</Label>}
              <Button icon="qr" label={t('Scan the QR code')} disabled={busy} onPress={() => void openScanner()} />
              <Label kind="subheadline" muted>{t('or')}</Label>
              <Field
                code
                label={t('Server address')}
                placeholder="meldbot.your-network.ts.net"
                editable={!busy}
                keyboardType="url"
                returnKeyType={target.server && !target.server.open ? 'next' : 'go'}
                value={address}
                onChangeText={(text) => {
                  setAddress(text)
                  setCode('')
                  setError('')
                }}
                onSubmitEditing={submitAddress}
              />
              {needsCode && (
                <Field ref={codeField} code label={t('Access code')} placeholder={t('Enter the code')} value={code} editable={!busy} onChangeText={changeCode} onSubmitEditing={submitAddress} />
              )}
              {problem || (target.error !== '' && <Label kind="subheadline" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{fromServer(target.error)}</Label>)}
              {error === '' && !busy && (target.checking || target.server) && (
                <View style={styles.connected} accessible accessibilityLiveRegion="polite">
                  {target.server ? <Icon name="check" size={14} color={colors.muted} /> : <ActivityIndicator size="small" color={colors.muted} />}
                  <Label kind="subheadline" muted style={styles.shrink}>{target.server ? t('Server found: {name}', { name: target.server.name }) : t('Checking the connection…')}</Label>
                </View>
              )}
              {settings}
              {address.trim() !== '' && <Button label={busy ? t('Connecting…') : target.error ? t('Try again') : t('Connect')} disabled={target.checking || (target.server !== undefined && !target.server.open && code.trim() === '')} busy={busy} onPress={submitAddress} />}
              {!target.server?.open && <Hint />}
            </>
          )}
          {step.name === 'code' && (
            <View style={styles.connected} accessible>
              <Icon name="check" size={14} color={colors.muted} />
              <Label kind="subheadline" muted style={styles.shrink}>{t('Server found: {name}', { name: step.server.name })}</Label>
            </View>
          )}
          {step.name === 'code' && (
            <>
              <Label kind="title1" accessibilityRole="header" style={styles.center}>{t('Enter the access code')}</Label>
              <Button icon="qr" label={t('Scan the QR code')} disabled={busy} onPress={() => void openScanner()} />
              <Label kind="subheadline" muted>{t('or')}</Label>
              <Field code label={t('Access code')} placeholder={t('Enter the code')} value={code} editable={!busy} onChangeText={changeCode} onSubmitEditing={() => submit(step.server)} />
              {problem}
              {settings}
              {code.trim() !== '' && <Button label={busy ? t('Connecting…') : t('Connect')} busy={busy} onPress={() => submit(step.server)} />}
              <Hint />
            </>
          )}
          {step.name === 'scan' && (
            <>
              <Label kind="title1" accessibilityRole="header" style={styles.center}>{t('Scan the QR code')}</Label>
              <Scanner
                onText={scan}
                onProblem={() => {
                  setStep(byHand)
                  setError(t('Could not turn on the camera. Enter the details by hand.'))
                }}
              />
              {problem || <Label muted style={styles.center}>{t('Point the camera at the QR code.')}</Label>}
              <Button kind="quiet" label={t('Enter by hand')} onPress={() => go(byHand)} />
            </>
          )}
        </Animated.View>
      </ScrollView>
    </View>
  )
}

function explain() {
  Alert.alert(t('Get the code from the server'), [
    t('Open a terminal on the server, for example over SSH, and run this command:'),
    CODE_COMMAND,
    t('It shows the access code, and a QR code too if the server knows its address. Scan the QR code or enter the address and code by hand.'),
    t('Without Docker, run npm run code in the Meldbot folder. With npm run phone, the access code is below the QR code.'),
  ].join('\n\n'), [
    { text: t('Copy the command'), onPress: () => void Clipboard.setStringAsync(CODE_COMMAND) },
    { text: t('Close'), style: 'cancel' },
  ], { cancelable: true })
}

function Hint() {
  return <>
    <Label kind="footnote" muted style={styles.center}>{t('In Meldbot, open Server settings and choose Connect a device.')}</Label>
    <Button kind="quiet" size="medium" icon="info" label={t('I have no connected devices')} onPress={explain} />
  </>
}

type RowProps = { server: Server; busy: boolean; switching: boolean; current: boolean; onPick?(): void; onRename(): void; onRemove(): void }

function ServerRow({ server, busy, switching, current, onPick, onRename, onRemove }: RowProps) {
  const name = titleOf(server)
  return (
    <View style={styles.row}>
      <Row title={name} note={<Label kind="footnote" muted>{server.url}</Label>} selected={current} style={styles.pick} disabled={busy} busy={switching}
        trail={switching && <ActivityIndicator size="small" color={colors.tint} />} onPress={onPick} />
      <Round kind="plain" disabled={busy} icon="rename" hitSlop={0} style={styles.action} label={t('Rename: {name}', { name })} onPress={onRename} />
      <Round kind="plain" disabled={busy} icon="remove" label={t('Remove from the list: {name}', { name })} hitSlop={0} style={styles.action} onPress={onRemove} />
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.paper },
  flow: { flex: 1 },
  bar: { paddingHorizontal: side },
  modalBar: { paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  scroll: { flex: 1 },
  content: { paddingTop: 20, paddingHorizontal: side },
  step: { alignItems: 'center', gap: 14 },
  left: { alignSelf: 'stretch' },
  center: { maxWidth: 340, textAlign: 'center' },
  error: { maxWidth: 340, textAlign: 'center', color: colors.error },
  connected: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  pick: { flex: 1, paddingRight: 6, paddingVertical: 14 },
  action: { width: 44, height: 44 },
})
