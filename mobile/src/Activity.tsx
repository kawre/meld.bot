import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useRef, useState } from 'react'
import { Platform, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native'
import { radius } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { activityOf, describeAction, elapsed } from '../../src/lib/activity'
import { type AgentId, agentOf, useAgents } from '../../src/lib/agents'
import type { Action, Turn } from '../../src/types'
import { Face } from './Face'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Glass } from './ui/Glass'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

/** At this many agents at once the rest is only counted. */
const MAX_NOW = 4
/** A time shows only for what takes a while. */
const LONG = 3000

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' })

/** Whether the finished steps are expanded; kept between replies and launches. */
const KEY = 'meldbot.activity'
let expanded = false
void AsyncStorage.getItem(KEY).then((value) => {
  expanded = value === 'true'
}, () => {})

type Props = {
  turn: Turn
  /** The agent of this chat. */
  agent: AgentId
  /** Shows the agents' browser; missing when they have none to watch. */
  onBrowser?(): void
}

/** What the agents are doing now, right above the message field, and on request everything they did in this reply. */
export function Activity({ turn, agent, onBrowser }: Props) {
  const agents = useAgents()
  const [open, setOpen] = useState(expanded)
  const log = useRef<ScrollViewInstance>(null)
  const { now, past, writing } = activityOf(turn)
  const time = useClock(now.length > 0)
  const nameOf = (id?: AgentId) => agentOf(agents, id).name
  /** Faces matter only when somebody else is working too. */
  const crowd = turn.actions?.some((action) => action.agent !== agent)

  if (!turn.actions?.length) return null

  const toggle = () => {
    expanded = !open
    setOpen(expanded)
    void AsyncStorage.setItem(KEY, String(expanded)).catch(() => {})
  }

  function line(action: Action) {
    const { icon, text } = describeAction(action, nameOf)
    const { id, kind, detail, state, at } = action
    const content = (
      <>
        {crowd && <Face agent={action.agent} size={20} variant="flat" />}
        <Icon name={state === 'failed' ? 'warning' : icon} size={14} color={agentOf(agents, action.agent).color} />
        <Label kind="subheadline" numberOfLines={1} style={styles.text}>
          {crowd && <Label kind="subheadline" style={styles.name}>{`${nameOf(action.agent)} `}</Label>}
          {text}
          {detail ? <Label kind="footnote" muted style={kind === 'command' && styles.code}>{`  ${detail.replace(/\s+/g, ' ')}`}</Label> : null}
        </Label>
        {state === 'working' && time - at > LONG && <Label kind="footnote" muted style={styles.time}>{elapsed(at, time)}</Label>}
      </>
    )
    return kind === 'browser' && onBrowser
      ? <Press key={id} label={`${text}. ${t('Watch the browser')}`} style={styles.line} onPress={onBrowser}>{content}</Press>
      : <View key={id} style={styles.line}>{content}</View>
  }

  return (
    <View style={styles.seat}>
      <Glass style={styles.box}>
        {open && past.length > 0 && (
          <ScrollView
            ref={log}
            style={styles.log}
            accessibilityLabel={t('Finished steps')}
            keyboardShouldPersistTaps="handled"
            // The newest is at the bottom, next to what is happening now.
            onContentSizeChange={() => log.current?.scrollToEnd({ animated: false })}
          >
            {past.map(line)}
          </ScrollView>
        )}
        <View style={styles.now}>
          <View style={styles.lines}>
            {now.slice(0, MAX_NOW).map(line)}
            {now.length > MAX_NOW && (
              <View style={styles.line}><Label kind="subheadline" muted>{t('{count} more', { count: now.length - MAX_NOW })}</Label></View>
            )}
            {now.length === 0 && (
              <View style={styles.line}>
                <Icon name={writing ? 'edit' : 'think'} size={14} color={agentOf(agents, agent).color} />
                <Label kind="subheadline" numberOfLines={1} style={styles.text}>{writing ? t('Writing the reply') : t('Thinking')}</Label>
              </View>
            )}
          </View>
          {past.length > 0 && (
            <Button
              kind="quiet"
              size="tiny"
              label={t('Steps: {count}', { count: past.length })}
              about={open ? t('Hide finished steps') : t('Show finished steps')}
              expanded={open}
              trail={<Icon name={open ? 'chevronDown' : 'chevronUp'} size={14} color={colors.muted} />}
              onPress={toggle}
            />
          )}
        </View>
      </Glass>
    </View>
  )
}

/** The current time, moving only while something is being waited for. */
function useClock(running: boolean) {
  const [time, setTime] = useState(Date.now)
  useEffect(() => {
    if (!running) return
    setTime(Date.now())
    const timer = setInterval(() => setTime(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  return time
}

const styles = StyleSheet.create({
  // Padding, not a margin, so the composer measures the gap too.
  seat: { paddingBottom: 6 },
  box: { overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous' },
  log: { maxHeight: 220, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.edge },
  now: { flexDirection: 'row', alignItems: 'flex-end' },
  lines: { flex: 1, paddingVertical: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 30, paddingHorizontal: 12 },
  text: { flex: 1 },
  name: { fontWeight: '600' },
  code: { fontFamily: mono },
  time: { fontVariant: ['tabular-nums'] },
})
