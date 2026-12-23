import { type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { codeFor } from '../../../core/link.js'
import { Button } from '../Button'
import { HERE } from '../cache'
import { servers, session } from '../connection'
import { Face } from '../Face'
import { Field } from '../Field'
import { Glass } from '../Glass'
import { haptics } from '../haptics'
import { Icon, type IconName } from '../Icon'
import { Label } from '../Label'
import type { Found, Server } from '../servers'
import { colors, isIOS } from '../theme'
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

type Step = { name: 'list' } | { name: 'address' } | { name: 'code' | 'scan'; server: Found }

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

/** Te same kroki co na komputerze: lista → adres i sprawdzenie połączenia → kod QR albo wpisany → otwarcie. */
export function ServersFlow({ ref, top, renew, onClose, onOpen }: FlowProps) {
  const [list, setList] = useState(servers.all)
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

  const check = (text: string) =>
    run(async () => {
      const server = await servers.check(text)
      if (server.open || server.code) {
        await servers.connect(server.url, server.code)
        return finish()
      }
      setCode('')
      setStep({ name: 'code', server })
    })
  // Otwarty serwer odrzucił zapisany kod: od razu pytamy o nowy.
  useEffect(() => {
    if (renew) void check(renew)
  }, [renew])

  const connect = (server: Found, given: () => string) =>
    run(async () => {
      try {
        await servers.connect(server.url, given())
      } catch (reason) {
        // Zły kod QR nie zamyka aparatu: można od razu pokazać następny.
        if (step.name === 'scan' && (reason as { code?: string }).code !== 'invalid') setStep({ name: 'code', server })
        throw reason
      }
      finish()
    })
  function submit(server: Found) {
    const text = code.trim()
    // Ktoś może wkleić tu cały link spod kodu QR.
    if (text) void connect(server, () => (/^https?:\/\//i.test(text) ? codeFor(text, server.url) : text))
  }
  async function scan(server: Found) {
    const { granted, blocked } = await askCamera()
    if (granted) return go({ name: 'scan', server })
    setBlocked(blocked)
    setError(blocked ? 'Telefon nie pozwala użyć aparatu. Włącz go dla Expo Go w ustawieniach albo wpisz kod ręcznie.' : 'Bez zgody na aparat wpisz kod ręcznie.')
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
        onPress: () => void run(async () => {
          await servers.remove(id)
          setList(servers.all())
        }),
      },
    ])
  }

  const back = step.name === 'list' ? null : (): void => go(step.name === 'scan' ? { name: 'code', server: step.server } : step.name === 'code' ? { name: 'address' } : { name: 'list' })
  useImperativeHandle(ref, () => ({
    back() {
      back?.()
      return back !== null
    },
  }))
  const problem = error !== '' && <Label kind="subheadline" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Label>

  return (
    <View style={[styles.flow, { paddingTop: top }]}>
      {(back || onClose) && (
        <View style={styles.bar}>
          {back ? <Round icon="back" label="Wróć" onPress={back} /> : <View />}
          {onClose && <Round icon="close" label="Zamknij" onPress={onClose} />}
        </View>
      )}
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
                  <Row
                    key={server.id}
                    server={server}
                    first={index === 0}
                    current={server.id === servers.current().id}
                    onPick={() => pick(server)}
                    onRemove={() => askRemove(server)}
                  />
                ))}
              </View>
              <Button icon="plus" label="Połącz z innym serwerem" onPress={() => go({ name: 'address' })} />
            </>
          )}
          {step.name === 'address' && (
            <>
              <Face size={112} />
              <Label kind="title1" accessibilityRole="header" style={styles.center}>Połącz z serwerem</Label>
              <Label muted style={styles.center}>Wpisz adres, pod którym działa Twój Meldbot.</Label>
              <Field
                label="Adres serwera"
                placeholder="meldbot.twoja-siec.ts.net"
                keyboardType="url"
                autoFocus={!renew}
                value={address}
                onChangeText={setAddress}
                onSubmitEditing={() => void check(address)}
              />
              {problem}
              <Button label={busy ? 'Sprawdzam połączenie…' : 'Dalej'} busy={busy} disabled={!address.trim()} onPress={() => void check(address)} />
            </>
          )}
          {(step.name === 'code' || step.name === 'scan') && (
            <View style={styles.connected} accessible>
              <Icon name="check" size={14} color={colors.muted} />
              <Label kind="subheadline" muted style={styles.shrink}>Połączono z {step.server.name}</Label>
            </View>
          )}
          {step.name === 'code' && (
            <>
              <Label kind="title1" accessibilityRole="header" style={styles.center}>Podaj kod dostępu</Label>
              <Button icon="qr" label="Zeskanuj kod QR" disabled={busy} onPress={() => void scan(step.server)} />
              <Label kind="subheadline" muted>albo</Label>
              <Field label="Kod dostępu" placeholder="Wpisz kod" value={code} onChangeText={setCode} onSubmitEditing={() => submit(step.server)} />
              {problem}
              {blocked && <Button quiet label="Otwórz ustawienia" onPress={() => void Linking.openSettings()} />}
              {code.trim() !== '' && <Button label={busy ? 'Łączę…' : 'Połącz'} busy={busy} onPress={() => submit(step.server)} />}
              <Label kind="footnote" muted style={styles.center}>
                Kod znajdziesz na urządzeniu, które już jest połączone: Ustawienia serwera → Połącz urządzenie. Albo na serwerze, poleceniem npm run code.
              </Label>
            </>
          )}
          {step.name === 'scan' && (
            <>
              <Label kind="title1" accessibilityRole="header" style={styles.center}>Zeskanuj kod QR</Label>
              <Scanner
                onText={(text) => void connect(step.server, () => codeFor(text, step.server.url))}
                onProblem={() => {
                  setStep({ name: 'code', server: step.server })
                  setError('Nie udało się włączyć aparatu. Wpisz kod ręcznie.')
                }}
              />
              {problem || <Label muted style={styles.center}>{busy ? 'Sprawdzam kod…' : 'Skieruj aparat na kod QR.'}</Label>}
              <Button quiet label="Wpisz kod ręcznie" onPress={() => go({ name: 'code', server: step.server })} />
            </>
          )}
        </Animated.View>
      </ScrollView>
    </View>
  )
}

/** Okrągły przycisk w rogu arkusza, jak w systemie. */
function Round({ icon, label, onPress }: { icon: IconName; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress}>
      <Glass style={styles.round}><Icon name={icon} size={17} fixed /></Glass>
    </Pressable>
  )
}

type RowProps = { server: Server; first: boolean; current: boolean; onPick(): void; onRemove(): void }

function Row({ server: { id, name, url }, first, current, onPick, onRemove }: RowProps) {
  const isComputer = id === HERE
  return (
    <View style={[styles.row, !first && styles.line]}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: current }} style={({ pressed }) => [styles.pick, pressed && styles.pressed]} onPress={onPick}>
        <Icon name={isComputer ? 'computer' : 'server'} size={20} color={colors.muted} />
        <View style={styles.name}>
          <Label numberOfLines={1}>{name}</Label>
          <Label kind="footnote" muted numberOfLines={2}>{isComputer ? 'Działa, gdy jest na nim uruchomione „npm run phone”' : url}</Label>
        </View>
        {current && <Icon name="check" size={17} />}
      </Pressable>
      {!isComputer && !current && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Usuń z listy: ${name}`} style={({ pressed }) => [styles.remove, pressed && styles.pressed]} onPress={onRemove}>
          <Icon name="close" size={14} color={colors.muted} />
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.paper },
  flow: { flex: 1 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  content: { paddingTop: 16, paddingHorizontal: 24 },
  step: { alignItems: 'center', gap: 14 },
  left: { alignSelf: 'stretch' },
  center: { maxWidth: 340, textAlign: 'center' },
  error: { maxWidth: 340, textAlign: 'center', color: colors.error },
  connected: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  list: { alignSelf: 'stretch', overflow: 'hidden', marginVertical: 4, borderRadius: 26, borderCurve: 'continuous', backgroundColor: colors.raised },
  row: { flexDirection: 'row' },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.edge },
  pick: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 18, paddingVertical: 10 },
  name: { flex: 1, gap: 1 },
  remove: { width: 52, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: colors.pressed },
})
