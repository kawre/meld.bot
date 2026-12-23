import { type Ref, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react'
import { Alert, Keyboard, Linking, Modal, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Bar } from '../ui/Bar'
import { Button } from '../ui/Button'
import { servers, session } from '../connection'
import { Face } from '../Face'
import { Field } from '../ui/Field'
import { haptics } from '../haptics'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { Round } from '../ui/Round'
import type { Found, Server } from '../servers'
import { colors, isIOS } from '../theme'
import { radius, side } from '../../../src/design/tokens'
import { Row } from '../ui/Row'
import { onOpenServers, type Reason } from './open'
import { askCamera, Scanner } from './Scanner'

/** Arkusz z serwerami na czas, gdy nie ma połączenia, więc nie ma też zakładki „Serwery”. */
export function ServersHost() {
  const [open, setOpen] = useState(false)
  // Numer otwarcia: arkusz zaczyna zawsze od początku, a przy zamykaniu nie znika przed końcem animacji.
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
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal
      statusBarTranslucent
      navigationBarTranslucent
      // Na iPhonie to przeciągnięcie arkusza w dół, a na Androidzie przycisk wstecz.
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
          onClose={close}
          onOpen={() => {
            close()
            void session.open()
          }}
        />
      </View>
    </Modal>
  )
}

/** `full`: obok adresu jest też pole na kod, bo oba są z kodu QR. */
type Step = { name: 'list' } | { name: 'address'; full?: boolean } | { name: 'code'; server: Found } | { name: 'scan'; from: Step }

/** Cofa o krok; fałsz, gdy to już lista. */
export type FlowHandle = { back(): boolean }

type FlowProps = {
  ref?: Ref<FlowHandle>
  /** Odstęp od góry ekranu. */
  top: number
  renew?: string
  /** Tylko w arkuszu; zakładki nie da się zamknąć. */
  onClose?(): void
  /** Serwer jest wybrany i trzeba go otworzyć. */
  onOpen(): void
}

/** Te same kroki co na komputerze: lista → adres i kod z kodu QR albo adres, a po sprawdzeniu połączenia kod → otwarcie. */
export function ServersFlow({ ref, top, renew, onClose, onOpen }: FlowProps) {
  const list = useSyncExternalStore(servers.subscribe, servers.all)
  const [step, setStep] = useState<Step>(renew ? { name: 'address' } : { name: 'list' })
  const [address, setAddress] = useState(renew ?? '')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** Zgodę na aparat można dać już tylko w ustawieniach telefonu. */
  const [blocked, setBlocked] = useState(false)
  const { bottom } = useSafeAreaInsets()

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
    setStep(next)
  }
  function finish() {
    haptics.finished()
    onOpen()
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
  // Otwarty serwer odrzucił zapisany kod: od razu pytamy o nowy.
  useEffect(() => {
    if (renew) void check(renew)
  }, [renew])

  /** Aparat wyłącza się od razu: dane z kodu QR widać w polach, a połączenie sprawdza się przy nich. */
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
    // Ktoś może wkleić tu cały link spod kodu QR.
    if (/^https?:\/\//i.test(text)) return scan(text)
    void run(async () => {
      await servers.connect(url, text)
      finish()
    })
  }
  const submitAddress = () => void check(address, step.name === 'address' && step.full ? code.trim() : '')
  async function openScanner() {
    Keyboard.dismiss()
    const { granted, blocked } = await askCamera()
    if (granted) return go({ name: 'scan', from: step })
    if (step.name === 'list') setStep({ name: 'address' })
    setBlocked(blocked)
    setError(blocked ? 'Telefon nie pozwala użyć aparatu. Włącz go dla Expo Go w ustawieniach albo wpisz dane ręcznie.' : 'Bez zgody na aparat wpisz dane ręcznie.')
  }
  function pick({ id }: Server) {
    if (id === servers.current().id) return onClose?.()
    void run(async () => {
      await servers.pick(id)
      finish()
    })
  }
  function askRemove({ id, name }: Server) {
    Alert.alert('Usunąć serwer z listy?', `${name}\n\nZ telefonu zniknie kod dostępu i kopia rozmów, także wiadomości, które jeszcze nie doszły. Rozmowy zostaną na serwerze.`, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => void run(() => servers.remove(id)),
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
  /** Dokąd wrócić ze skanera, żeby wpisać dane. */
  const byHand: Step = step.name === 'scan' && step.from.name !== 'list' ? step.from : { name: 'address' }
  const problem = error !== '' && <Label kind="subheadline" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Label>
  const settings = blocked && <Button kind="quiet" label="Otwórz ustawienia" onPress={() => void Linking.openSettings()} />

  return (
    <View style={[styles.flow, { paddingTop: top }]}>
      <View style={styles.bar}>
        <Bar
          title={back || onClose ? undefined : 'Serwery'}
          left={
            back ? <Round icon="back" label="Wróć" onPress={back} />
            : !onClose && <Round icon="qr" label="Zeskanuj kod QR" disabled={busy} onPress={() => void openScanner()} />
          }
          right={
            onClose ? <Round icon="close" label="Zamknij" onPress={onClose} />
            : !back && <Round icon="add" label="Połącz z innym serwerem" disabled={busy} onPress={() => go({ name: 'address' })} />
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
              {onClose && <Label kind="title1" accessibilityRole="header" style={styles.left}>Serwery</Label>}
              <Label muted style={styles.left}>Telefon łączy się z Meldbotem, który już gdzieś działa. Każdy serwer ma własne rozmowy i agentów.</Label>
              {problem}
              <View style={styles.list}>
                {list.map((server, index) => (
                  <ServerRow
                    key={server.id}
                    server={server}
                    first={index === 0}
                    current={server.id === servers.current().id}
                    onPick={() => pick(server)}
                    onRemove={() => askRemove(server)}
                  />
                ))}
              </View>
              {/* W zakładce robi to przycisk u góry. */}
              {onClose && <Button icon="add" label="Połącz z innym serwerem" onPress={() => go({ name: 'address' })} />}
            </>
          )}
          {step.name === 'address' && (
            <>
              <Face size={112} />
              <Label kind="title1" accessibilityRole="header" style={styles.center}>Połącz z serwerem</Label>
              {!step.full && <Label muted style={styles.center}>W kodzie QR jest adres i kod dostępu, więc nic nie trzeba wpisywać.</Label>}
              <Button icon="qr" label="Zeskanuj kod QR" disabled={busy} onPress={() => void openScanner()} />
              <Label kind="subheadline" muted>albo</Label>
              <Field
                code
                label="Adres serwera"
                placeholder="meldbot.twoja-siec.ts.net"
                keyboardType="url"
                value={address}
                onChangeText={setAddress}
                onSubmitEditing={submitAddress}
              />
              {step.full && <Field code label="Kod dostępu" placeholder="Wpisz kod" value={code} onChangeText={setCode} onSubmitEditing={submitAddress} />}
              {problem}
              {settings}
              {address.trim() !== '' && <Button label={busy ? 'Sprawdzam połączenie…' : step.full ? 'Połącz' : 'Dalej'} busy={busy} onPress={submitAddress} />}
              <Label kind="footnote" muted style={styles.center}>
                Kod QR pokaże urządzenie, które już jest połączone: Ustawienia serwera → Połącz urządzenie. Na serwerze: polecenie npm run code.
              </Label>
            </>
          )}
          {step.name === 'code' && (
            <View style={styles.connected} accessible>
              <Icon name="check" size={14} color={colors.muted} />
              <Label kind="subheadline" muted style={styles.shrink}>Połączono z {step.server.name}</Label>
            </View>
          )}
          {step.name === 'code' && (
            <>
              <Label kind="title1" accessibilityRole="header" style={styles.center}>Podaj kod dostępu</Label>
              <Button icon="qr" label="Zeskanuj kod QR" disabled={busy} onPress={() => void openScanner()} />
              <Label kind="subheadline" muted>albo</Label>
              <Field code label="Kod dostępu" placeholder="Wpisz kod" value={code} onChangeText={setCode} onSubmitEditing={() => submit(step.server)} />
              {problem}
              {settings}
              {code.trim() !== '' && <Button label={busy ? 'Łączę…' : 'Połącz'} busy={busy} onPress={() => submit(step.server)} />}
              <Label kind="footnote" muted style={styles.center}>
                Kod znajdziesz na urządzeniu, które już jest połączone: Ustawienia serwera → Połącz urządzenie. Albo na serwerze: poleceniem npm run code, a w domowej sieci pod kodem QR z npm run phone.
              </Label>
            </>
          )}
          {step.name === 'scan' && (
            <>
              <Label kind="title1" accessibilityRole="header" style={styles.center}>Zeskanuj kod QR</Label>
              <Scanner
                onText={scan}
                onProblem={() => {
                  setStep(byHand)
                  setError('Nie udało się włączyć aparatu. Wpisz dane ręcznie.')
                }}
              />
              {problem || <Label muted style={styles.center}>Skieruj aparat na kod QR.</Label>}
              <Button kind="quiet" label="Wpisz ręcznie" onPress={() => go(byHand)} />
            </>
          )}
        </Animated.View>
      </ScrollView>
    </View>
  )
}

type RowProps = { server: Server; first: boolean; current: boolean; onPick(): void; onRemove(): void }

function ServerRow({ server: { id, name, url }, first, current, onPick, onRemove }: RowProps) {
  return (
    <View style={[styles.row, !first && styles.line]}>
      <Row icon="server" title={name} note={url} selected={current} style={styles.pick} onPress={onPick} />
      {!current && <Round kind="plain" icon="close" label={`Usuń z listy: ${name}`} style={styles.remove} onPress={onRemove} />}
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.paper },
  flow: { flex: 1 },
  bar: { paddingHorizontal: side },
  scroll: { flex: 1 },
  content: { paddingTop: 16, paddingHorizontal: 24 },
  step: { alignItems: 'center', gap: 14 },
  left: { alignSelf: 'stretch' },
  center: { maxWidth: 340, textAlign: 'center' },
  error: { maxWidth: 340, textAlign: 'center', color: colors.error },
  connected: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  list: { alignSelf: 'stretch', overflow: 'hidden', marginVertical: 4, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.raised },
  row: { flexDirection: 'row', alignItems: 'center' },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.edge },
  pick: { flex: 1, paddingHorizontal: side },
  remove: { marginRight: 8 },
})
