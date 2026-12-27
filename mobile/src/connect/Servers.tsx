import { useReducedMotion } from 'react-native-reanimated'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { type Ref, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react'
import { ActivityIndicator, Alert, Keyboard, Linking, Modal, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fromServer, t } from '../../../src/i18n'
import { CODE_COMMAND } from '../../../src/lib/server'
import { useAddressCheck } from '../../../src/lib/useAddressCheck'
import { Card } from '../ui/Card'
import { Bar } from '../ui/Bar'
import { Button } from '../ui/Button'
import { servers, session } from '../connection'
import { ask } from '../ask'
import { Face } from '../Face'
import { Field } from '../ui/Field'
import { haptics } from '../haptics'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { forget } from '../push'
import { Round } from '../ui/Round'
import { type Found, type Server, titleOf } from '../servers'
import { colors, isIOS } from '../theme'
import { radius, side } from '../../../src/design/tokens'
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
        {isIOS && <View style={styles.grabber} />}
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
  onPair?(): void
}

/** The same steps as on the computer: list → address and code from a QR code, or the address and, once the connection is checked, the code → opening. */
export function ServersFlow({ ref, top, renew, add, onClose, onLeave, onPair }: FlowProps) {
  const list = useSyncExternalStore(servers.subscribe, servers.all)
  const [step, setStep] = useState<Step>(renew || add ? { name: 'address' } : { name: 'list' })
  const [address, setAddress] = useState(renew ?? '')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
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
        await servers.connect(server.url, code)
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
    const text = code.trim()
    if (!target.server) return target.retry()
    if (/^https?:\/\//i.test(text)) return scan(text)
    if (!text && !target.server.open) return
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
    if (step.name === 'list') setStep({ name: 'address' })
    setBlocked(blocked)
    setError(blocked ? t('The phone does not allow using the camera. Turn it on for Expo Go in the settings or enter the details by hand.') : t('Without camera access, enter the details by hand.'))
  }
  function pick({ id }: Server) {
    if (id === servers.current()?.id) return onClose?.()
    void run(async () => {
      await servers.pick(id)
      finish()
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
          left={
            back ? <Round icon="back" label={t('Back to the previous step')} onPress={back} />
            : !onClose && <Round icon="qr" label={t('Scan the QR code')} disabled={busy} onPress={() => void openScanner()} />
          }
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
        <Animated.View key={step.name} entering={FadeIn.duration(220)} style={styles.step}>
          {step.name === 'list' && (
            <>
              <Label kind="largeTitle" accessibilityRole="header" style={styles.left}>{t('Servers')}</Label>
              {problem}
              {list.length > 0 && <View style={styles.list}>
                {list.map((server, index) => (
                  <ServerRow
                    key={server.id}
                    server={server}
                    first={index === 0}
                    current={server.id === servers.current()?.id}
                    onPick={() => pick(server)}
                    onRename={() => askName(server)}
                    onRemove={() => askRemove(server)}
                  />
                ))}
              </View>}
              <Label kind="footnote" muted style={[styles.left, { marginHorizontal: 12 }]}>{t('The phone connects to a Meldbot that is already running somewhere. Each server has its own chats and agents.')}</Label>
              {(onPair || !onClose) && <Card>
                {onPair && <Row icon="qr" title={t('Connect a device')} onPress={onPair} />}
                {!onClose && <Row separated={!!onPair} icon="tool" title={t('Settings')} trail={<Icon name="chevronRight" size={14} color={colors.muted} />} onPress={() => router.push('/settings')} />}
              </Card>}
              {/* In the tab, the button at the top does this. */}
              {onClose && <Button icon="add" label={t('Connect to another server')} onPress={() => go({ name: 'address' })} />}
            </>
          )}
          {step.name === 'address' && (
            <>
              <Face size={84} />
              <Label kind="title1" accessibilityRole="header" style={styles.center}>{t('Connect to a server')}</Label>
              {!step.full && <Label muted style={styles.center}>{t('The QR code holds the address and access code, so there is nothing to type.')}</Label>}
              <Button icon="qr" label={t('Scan the QR code')} disabled={busy} onPress={() => void openScanner()} />
              <Label kind="subheadline" muted>{t('or')}</Label>
              <Field
                code
                label={t('Server address')}
                placeholder="meldbot.your-network.ts.net"
                keyboardType="url"
                value={address}
                onChangeText={(text) => {
                  setAddress(text)
                  setCode('')
                  setError('')
                }}
                onSubmitEditing={submitAddress}
              />
              <Field code label={t('Access code')} placeholder={t('Enter the code')} value={code} onChangeText={setCode} onSubmitEditing={submitAddress} editable={target.server !== undefined} style={!target.server && styles.locked} />
              {problem || (target.error !== '' && <Label kind="subheadline" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{fromServer(target.error)}</Label>)}
              {error === '' && !busy && (target.checking || target.server) && (
                <View style={styles.connected} accessible accessibilityLiveRegion="polite">
                  {target.server ? <Icon name="check" size={14} color={colors.muted} /> : <ActivityIndicator size="small" color={colors.muted} />}
                  <Label kind="subheadline" muted style={styles.shrink}>{target.server ? t('Server found: {name}', { name: target.server.name }) : t('Checking the connection…')}</Label>
                </View>
              )}
              {settings}
              {address.trim() !== '' && <Button label={busy ? t('Connecting…') : target.error ? t('Try again') : t('Connect')} disabled={target.checking || (target.server !== undefined && !target.server.open && code.trim() === '')} busy={busy} onPress={submitAddress} />}
              <Hint />
            </>
          )}
          {step.name === 'code' && (
            <View style={styles.connected} accessible>
              <Icon name="check" size={14} color={colors.muted} />
              <Label kind="subheadline" muted style={styles.shrink}>{t('Connected to {name}', { name: step.server.name })}</Label>
            </View>
          )}
          {step.name === 'code' && (
            <>
              <Label kind="title1" accessibilityRole="header" style={styles.center}>{t('Enter the access code')}</Label>
              <Button icon="qr" label={t('Scan the QR code')} disabled={busy} onPress={() => void openScanner()} />
              <Label kind="subheadline" muted>{t('or')}</Label>
              <Field code label={t('Access code')} placeholder={t('Enter the code')} value={code} onChangeText={setCode} onSubmitEditing={() => submit(step.server)} />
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

type RowProps = { server: Server; first: boolean; current: boolean; onPick(): void; onRename(): void; onRemove(): void }

function ServerRow({ server, first, current, onPick, onRename, onRemove }: RowProps) {
  const name = titleOf(server)
  return (
    <View style={styles.row}>
      {!first && <View style={styles.line} />}
      <Row icon="server" title={name} note={server.url} selected={current} style={styles.pick} onPress={onPick} />
      <Round kind="plain" size="float" icon="info" label={t('Manage servers') + ', ' + name} style={styles.details}
        onPress={() => Alert.alert(name, server.url, [
          { text: t('Rename server'), onPress: onRename },
          { text: t('Remove from the list'), style: 'destructive', onPress: onRemove },
          { text: t('Cancel'), style: 'cancel' },
        ])} />
    </View>
  )
}

const styles = StyleSheet.create({
  grabber: { position: 'absolute', top: 6, alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.edge },
  sheet: { flex: 1, backgroundColor: colors.paper },
  flow: { flex: 1 },
  bar: { paddingHorizontal: side },
  modalBar: { paddingBottom: 2 },
  scroll: { flex: 1 },
  content: { paddingTop: 6, paddingHorizontal: 20 },
  step: { alignItems: 'center', gap: 14 },
  left: { alignSelf: 'stretch' },
  center: { maxWidth: 340, textAlign: 'center' },
  locked: { opacity: 0.4 },
  error: { maxWidth: 340, textAlign: 'center', color: colors.error },
  connected: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  list: { alignSelf: 'stretch', overflow: 'hidden', marginVertical: 4, borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: colors.raised },
  row: { flexDirection: 'row', alignItems: 'center' },
  line: { position: 'absolute', top: 0, left: side + 32, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  pick: { flex: 1, paddingLeft: side, paddingRight: 4, paddingVertical: 15 },
  details: { marginRight: 8 },
})
