import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { radius, side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import type { ChatTask } from '../../src/lib/chatTasks'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Row } from './ui/Row'

const Sign = ({ task: { state, icon } }: { task: ChatTask }) =>
  icon ? <Icon name={icon} size={16} color={state === 'asking' ? colors.ink : state === 'failed' ? colors.error : colors.muted} /> : <ActivityIndicator size="small" color={colors.muted} />

type ListProps = { tasks: ChatTask[]; focused?: string; onOpen(id: string): void }

export function ChatTasks({ tasks, focused, onOpen }: ListProps) {
  const groups = [
    { title: t('In progress'), list: tasks.filter(({ going }) => going) },
    { title: t('Earlier'), list: tasks.filter(({ going }) => !going) },
  ].filter(({ list }) => list.length > 0)
  return (
    <View style={styles.root}>
      <Label kind="subheadline" muted accessibilityRole="header">{t('Tasks')}</Label>
      <Label kind="footnote" muted>{t(tasks.length > 0 ? 'Choose one to see only its messages.' : 'Tasks and workflows from this chat will show here.')}</Label>
      {groups.map(({ title, list }) => (
        <View key={title}>
          <Label kind="footnote" muted accessibilityRole="header">{title}</Label>
          <View style={styles.list}>
            {list.map((task) => (
              <Row
                key={task.id}
                icon={task.workflow ? 'workflow' : 'command'}
                title={task.name}
                note={[task.progress, task.workflow ? t('Workflow') : task.project ?? task.program].filter(Boolean).join(' · ')}
                selected={task.id === focused}
                trail={<Sign task={task} />}
                onPress={() => onOpen(task.id)}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  )
}

type BarProps = { task: ChatTask; top: number; onWorkflow(workflow: string): void; onClose(): void }

export function TaskBar({ task, top, onWorkflow, onClose }: BarProps) {
  const { workflow, name, progress, program, project, model } = task
  return (
    <View style={[styles.seat, { paddingTop: top + 4 }]} accessibilityLabel={t('Only messages about this task')}>
      <View style={styles.card}>
        <View style={styles.about}>
          <Sign task={task} />
          <View style={styles.text}>
            <Label kind="subheadline" numberOfLines={2} style={styles.name}>{name}</Label>
            <Label kind="footnote" muted numberOfLines={1}>{[progress, ...(workflow ? [t('Workflow')] : [project, model, program])].filter(Boolean).join(' · ')}</Label>
          </View>
        </View>
        <View style={styles.actions}>
          {workflow && <Button kind="quiet" size="small" label={t('Open')} about={t('Open the workflow')} onPress={() => onWorkflow(workflow)} />}
          <Button kind="soft" size="small" icon="close" label={t('Show the whole chat')} onPress={onClose} />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: 8, paddingBottom: 18 },
  list: { marginHorizontal: -side },
  seat: { zIndex: 1, paddingHorizontal: 12, paddingBottom: 6 },
  card: { gap: 8, padding: 12, borderRadius: radius.large, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge, backgroundColor: colors.raised },
  about: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  text: { flex: 1 },
  name: { fontWeight: '600' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 4 },
})
