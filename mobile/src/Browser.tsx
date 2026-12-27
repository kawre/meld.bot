import { useReducedMotion } from 'react-native-reanimated'
import { useState, useSyncExternalStore } from 'react'
import { AppState, Image, Modal, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { agentOf, useAgents } from '../../src/lib/agents'
import { browserText, stepText, useBrowser } from '../../src/lib/useBrowser'
import type { Action, BrowserStep } from '../../src/types'
import { useConversations } from './chats'
import { Face } from './Face'
import { colors } from './theme'
import { Dot } from './ui/Dot'
import { Empty } from './ui/Empty'
import { Spinner } from './ui/Spinner'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { Round } from './ui/Round'

const subscribe = (listener: () => void) => {
  const change = AppState.addEventListener('change', listener)
  return () => change.remove()
}
const isActive = () => AppState.currentState === 'active'

/** The same live browser as in the panel on the computer. */
export function Browser({ onDismiss, inline, chat, open }: { onDismiss?: () => void; inline?: Action; chat?: string; open: boolean }) {
  const still = useReducedMotion()
  const { status, connection } = useConversations()
  const available = status?.browser ?? false
  const active = useSyncExternalStore(subscribe, isActive)
  const { collapsed, collapse, screens, screen, loading, image, lost, pick, control, notice } = useBrowser(chat, open && active && available, connection, inline)
  const agents = useAgents()
  const [large, setLarge] = useState(false)

  if (inline && (!screen || screen.agent !== inline.agent || (!screen.url && !image))) return null
  if (!screen && loading) return <Spinner size="large" label={t('Loading…')} />
  if (!screen) return <Empty icon="computer" text={t(browserText[!available ? 'none' : lost ? 'lost' : 'idle'])} />
  const name = agentOf(agents, screen.agent).name
  const label = t('The page {name} has open', { name })
  return (
    <View style={styles.root}>
      {inline && (
        <View style={styles.header}>
          <Press expanded={!collapsed} style={styles.toggle} onPress={() => collapse(!collapsed)}>
            <Icon name="computer" size={18} color={colors.muted} />
            <Label kind="subheadline" style={{ flex: 1 }} numberOfLines={1}>{name} · {control ? t('Waits for your help') : t('Browser')}</Label>
            <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={16} color={colors.muted} />
          </Press>
          <Round icon="close" label={t('Close')} onPress={onDismiss} />
        </View>
      )}
      {!collapsed && <>
        {!inline && screens.length > 1 && (
          <View style={styles.agents}>
            {screens.map(({ agent }) => (
              <Press key={agent} selected={agent === screen.agent} style={[styles.agent, agent === screen.agent && styles.picked]} onPress={() => pick(agent)}>
                <Face agent={agent} size={20} />
                <Label kind="footnote">{agentOf(agents, agent).name}</Label>
              </Press>
            ))}
          </View>
        )}
        {image ? (
          <Press label={t('Enlarge the view')} style={styles.page} onPress={() => setLarge(true)}>
            {/* Without the fade, consecutive pictures do not blink on Android. */}
            <Image source={{ uri: image }} fadeDuration={0} resizeMode="contain" accessibilityLabel={label} style={styles.picture} />
          </Press>
        ) : (
          <View style={[styles.page, styles.closed]}>{loading ? <Spinner label={t('Loading…')} /> : <Label kind="footnote" muted>{t(browserText.closed)}</Label>}</View>
        )}
        {lost ? <Label kind="footnote" muted>{t(browserText.lost)}</Label> : (
          <View>
            <Label kind="subheadline" numberOfLines={1} style={styles.title}>{screen.title || name}</Label>
            <Label kind="footnote" muted numberOfLines={1}>{screen.url}</Label>
          </View>
        )}
        {notice && <Label kind="footnote">{notice}</Label>}
        {control && <Press onPress={() => void control()} style={styles.agent}><Label kind="subheadline">{t('Return control')}</Label></Press>}
        {!inline && <View style={styles.steps}>
          {[...screen.steps].reverse().map((step, index) => <Step key={step.id} step={step} first={index === 0} />)}
        </View>}
        <Modal visible={large && image !== null} animationType={still ? 'none' : 'fade'} statusBarTranslucent navigationBarTranslucent onRequestClose={() => setLarge(false)}>
          <Large image={image} label={label} control={control} onClose={() => setLarge(false)} />
        </Modal>
      </>}
    </View>
  )
}

/** The whole screen. The app does not turn with the phone, so the wide picture lies on its side. */
function Large({ image, label, onClose, control }: {
  image: string | null; label: string; onClose(): void; control: ReturnType<typeof useBrowser>['control']
}) {
  const [aspect, setAspect] = useState(0)
  const { top, right } = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  return (
    <View style={styles.large}>
      {image && <Image source={{ uri: image }} fadeDuration={0} resizeMode="contain" accessibilityLabel={label}
        onLoad={({ nativeEvent: { source } }) => setAspect(source.width / source.height)}
        style={{ width: height, height: width, transform: [{ rotate: '90deg' }] }} />}
      {control && aspect > 0 && <Press label={label} style={StyleSheet.absoluteFill} onPress={({ nativeEvent }) => {
        const w = Math.min(height, width * aspect)
        const h = w / aspect
        const x = (nativeEvent.locationY - (height - w) / 2) / w
        const y = 1 - (nativeEvent.locationX - (width - h) / 2) / h
        if (x >= 0 && x < 1 && y >= 0 && y < 1) void control({ x, y })
      }} />}
      <View style={[styles.close, { top: top + 8, right: right + 16 }]}>
        <Round icon="close" label={t('Close')} onPress={onClose} />
      </View>
    </View>
  )
}

function Step({ step, first }: { step: BrowserStep; first: boolean }) {
  return (
    <View style={styles.step}>
      <View style={styles.mark}>
        {step.state === 'working' ? <Dot /> : <Icon name={step.state === 'done' ? 'check' : 'warning'} size={14} color={step.state === 'done' ? colors.muted : colors.error} />}
      </View>
      <View style={styles.fill}>
        <Label kind="subheadline" muted={!first}>{stepText(step)}</Label>
        {step.detail !== '' && <Label kind="footnote" muted numberOfLines={1}>{step.detail}</Label>}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  fill: { flex: 1 },
  agents: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  agent: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.medium },
  picked: { backgroundColor: colors.raised },
  page: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge, borderRadius: radius.small, backgroundColor: colors.raised },
  picture: { width: '100%', aspectRatio: 16 / 9 },
  closed: { alignItems: 'center', justifyContent: 'center', minHeight: 120 },
  title: { fontWeight: '600' },
  steps: { gap: 10, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.edge },
  step: { flexDirection: 'row', gap: 9 },
  mark: { alignItems: 'center', justifyContent: 'center', width: 16, height: 20 },
  large: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paper },
  close: { position: 'absolute' },
})
