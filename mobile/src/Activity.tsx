import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useRef, useState } from 'react'
import { ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native'
import { radius } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { activityOf, elapsed, type Line } from '../../src/lib/activity'
import { type AgentId, agentOf, useAgents } from '../../src/lib/agents'
import type { Turn } from '../../src/types'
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
  const nameOf = (id?: AgentId) => agentOf(agents, id).name
  const { now, past } = activityOf(turn, agent, nameOf)
  const time = useClock(now.some(({ at }) => at))
  /** Faces matter only when somebody else is working too. */
  const crowd = [...now, ...past].some((line) => line.agent !== agent)

  if (!turn.actions?.length && !turn.tasks?.length) return null

  const toggle = () => {
    expanded = !open
    setOpen(expanded)
    void AsyncStorage.setItem(KEY, String(expanded)).catch(() => {})
  }

  function current({ id, agent, text, at, browser }: Line) {
    const content = (
      <>
        <Face agent={agent} size={24} variant="flat" />
        <Label kind="subheadline" numberOfLines={2} style={styles.text}>
          {crowd && <Label kind="subheadline" style={styles.name}>{`${nameOf(agent)}  `}</Label>}
          {text}
        </Label>
        {at && time - at > LONG ? <Label kind="footnote" muted style={styles.time}>{elapsed(at, time)}</Label> : null}
      </>
    )
    return browser && onBrowser
      ? <Press key={id} label={`${text}. ${t('Watch the browser')}`} style={styles.line} onPress={onBrowser}>{content}</Press>
      : <View key={id} style={styles.line}>{content}</View>
  }

  const finished = ({ id, agent, text, detail, failed }: Line) => (
    <View key={id} style={styles.line}>
      <Icon name={failed ? 'warning' : 'check'} size={14} color={colors.muted} />
      <Label kind="subheadline" muted numberOfLines={1} style={styles.text}>
        {crowd && `${nameOf(agent)}  `}
        {text}
        {detail ? `: ${detail.replace(/\s+/g, ' ')}` : null}
      </Label>
    </View>
  )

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
            {past.map(finished)}
          </ScrollView>
        )}
        <View style={styles.now}>
          <View style={styles.lines}>
            {now.slice(0, MAX_NOW).map(current)}
            {now.length > MAX_NOW && (
              <View style={styles.line}><Label kind="subheadline" muted>{t('{count} more', { count: now.length - MAX_NOW })}</Label></View>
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
  now: { flexDirection: 'row', alignItems: 'flex-end', paddingRight: 6 },
  lines: { flex: 1, paddingVertical: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34, paddingHorizontal: 12 },
  text: { flex: 1 },
  name: { fontWeight: '600' },
  time: { fontVariant: ['tabular-nums'] },
})
