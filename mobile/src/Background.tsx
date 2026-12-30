import { useSyncExternalStore } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { radius } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { backgroundOf, summaryOf, toolsOf } from '../../src/lib/background'
import { taskId } from '../../src/lib/chatTasks'
import type { AdapterTask, FlowJob, FlowRun, Turn, Workflow } from '../../src/types'
import { backgroundFolded } from './look'
import { colors } from './theme'
import { ToolIcon } from './ToolIcon'
import { Glass } from './ui/Glass'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

const MAX_SHOWN = 4
const toneOf = (state: string) => (state === 'asking' ? colors.ink : state === 'failed' ? colors.error : colors.muted)
const Spin = () => <View style={styles.spinner}><ActivityIndicator size="small" color={colors.muted} /></View>

type Props = { workflows: Workflow[]; runs: FlowRun[]; jobs: FlowJob[]; turns: Record<string, Turn>; tasks: AdapterTask[]; chat?: string; onOpen(workflow: string): void; onTask(id: string): void }

export function Background({ workflows, runs, jobs, turns, tasks, chat, onOpen, onTask }: Props) {
  const folded = useSyncExternalStore(backgroundFolded.subscribe, backgroundFolded.read)
  const all = backgroundOf(workflows, runs, turns, tasks, chat, jobs)
  if (all.length === 0) return null
  const summary = summaryOf(all)
  const tools = toolsOf(all)
  return (
    <View style={styles.seat} accessibilityLabel={t('Running in the background')}>
      <Glass style={styles.box}>
        <Press label={folded ? [...tools.map(({ name }) => name), ...summary.map(({ text }) => text)].join('. ') : t('Running in the background')} expanded={!folded} style={styles.line} onPress={() => backgroundFolded.set(!folded)}>
          {folded && (
            <View style={styles.tools}>
              {tools.map(({ id, workflow, kind }) => <ToolIcon key={id} workflow={workflow} kind={kind} size={26} />)}
            </View>
          )}
          {folded ? (
            <View style={styles.summary}>
              {summary.map(({ state, icon, text }) => (
                <View key={state} style={styles.count}>
                  {icon ? <Icon name={icon} size={14} color={toneOf(state)} /> : <Spin />}
                  <Label kind="footnote" style={{ color: toneOf(state) }}>{text}</Label>
                </View>
              ))}
            </View>
          ) : <Label kind="footnote" muted style={styles.text}>{t('Running in the background')}</Label>}
          <Icon name={folded ? 'chevronUp' : 'chevronDown'} size={12} color={colors.muted} />
        </Press>
        {!folded && all.slice(0, MAX_SHOWN).map(({ id, workflow, number, name, step, progress, state, kind, icon }) => {
          const sign = icon ?? (state === 'asking' ? 'question' : undefined)
          const label = [name, step, progress].filter(Boolean).join('. ')
          const about = (
            <>
              <ToolIcon workflow={workflow} kind={kind} />
              <View style={styles.text}>
                <Label kind="subheadline" numberOfLines={1} style={styles.name}>{name}</Label>
                {step ? <Label kind="footnote" muted numberOfLines={1}>{step}</Label> : null}
              </View>
              <View style={styles.count}>
                {sign ? <Icon name={sign} size={14} color={toneOf(state)} /> : <Spin />}
                <Label kind="footnote" style={{ color: toneOf(state) }}>{progress}</Label>
              </View>
            </>
          )
          return workflow || number ? (
            <Press key={id} label={label} style={styles.line} onPress={() => (workflow ? onOpen(workflow) : number && onTask(taskId(number)))}>
              {about}
              <Icon name="chevronRight" size={12} color={colors.muted} />
            </Press>
          ) : <View key={id} accessible accessibilityLabel={label} style={styles.line}>{about}</View>
        })}
        {!folded && all.length > MAX_SHOWN && <View style={styles.line}><Label kind="footnote" muted>{t('{count} more', { count: all.length - MAX_SHOWN })}</Label></View>}
      </Glass>
    </View>
  )
}

const styles = StyleSheet.create({
  seat: { paddingBottom: 6 },
  box: { overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous', paddingVertical: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, paddingVertical: 3 },
  summary: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, paddingVertical: 6 },
  tools: { flexDirection: 'row', gap: 4 },
  spinner: { width: 14, height: 14, alignItems: 'center', justifyContent: 'center', transform: [{ scale: 0.7 }] },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  text: { flex: 1 },
  name: { fontWeight: '600' },
})
