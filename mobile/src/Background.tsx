import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { radius } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { backgroundOf } from '../../src/lib/background'
import type { AdapterTask, FlowJob, FlowRun, Turn, Workflow } from '../../src/types'
import { colors } from './theme'
import { Glass } from './ui/Glass'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

const MAX_SHOWN = 4

type Props = { workflows: Workflow[]; runs: FlowRun[]; jobs: FlowJob[]; turns: Record<string, Turn>; tasks: AdapterTask[]; chat?: string; onOpen(workflow: string): void }

export function Background({ workflows, runs, jobs, turns, tasks, chat, onOpen }: Props) {
  const all = backgroundOf(workflows, runs, turns, tasks, chat, jobs)
  if (all.length === 0) return null
  return (
    <View style={styles.seat} accessibilityLabel={t('Running in the background')}>
      <Glass style={styles.box}>
        {all.slice(0, MAX_SHOWN).map(({ id, workflow, name, step, progress, asking, icon }) => {
          const label = [name, step, progress].filter(Boolean).join('. ')
          const about = (
            <>
              {icon || asking ? <Icon name={icon ?? 'question'} size={16} color={asking ? colors.ink : colors.muted} /> : <ActivityIndicator size="small" color={colors.muted} />}
              <View style={styles.text}>
                <Label kind="subheadline" numberOfLines={1} style={styles.name}>{name}</Label>
                {step ? <Label kind="footnote" muted numberOfLines={1}>{step}</Label> : null}
              </View>
              <Label kind="footnote" muted={!asking}>{progress}</Label>
            </>
          )
          return workflow ? (
            <Press key={id} label={label} style={styles.line} onPress={() => onOpen(workflow)}>
              {about}
              <Icon name="chevronRight" size={12} color={colors.muted} />
            </Press>
          ) : <View key={id} accessible accessibilityLabel={label} style={styles.line}>{about}</View>
        })}
        {all.length > MAX_SHOWN && <View style={styles.line}><Label kind="footnote" muted>{t('{count} more', { count: all.length - MAX_SHOWN })}</Label></View>}
      </Glass>
    </View>
  )
}

const styles = StyleSheet.create({
  seat: { paddingBottom: 6 },
  box: { overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous', paddingVertical: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 14 },
  text: { flex: 1 },
  name: { fontWeight: '600' },
})
