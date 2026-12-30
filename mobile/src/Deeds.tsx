import { useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { fromServer, locale, t } from '../../src/i18n'
import { nameDeed } from '../../src/lib/activity'
import { agentOf, LEAD, useAgents } from '../../src/lib/agents'
import { taskId } from '../../src/lib/chatTasks'
import { deedStates, describeDeed, iconOf, unfolded } from '../../src/lib/deeds'
import type { Chat, Deed, TaskReference } from '../../src/types'
import { Face } from './Face'
import { Raw, Technical } from './Technical'
import { colors } from './theme'
import { ThreadIcon } from './ThreadIcon'
import { ToolIcon } from './ToolIcon'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

const signs = { waiting: 'consent', failed: 'warning', refused: 'close' } as const

const clock = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })

type Props = {
  deeds: Deed[]
  chat: string
  talker: string
  /** Every row keeps its details at hand. */
  technical: boolean
  references: TaskReference[]
  onTask?(id: string): void
  /** The thread an action was about, when it is still there. */
  threadOf?(deed: Deed): { chat: Chat; open(): void } | undefined
}

export function Deeds({ deeds, chat, talker, technical, references, onTask, threadOf }: Props) {
  const agents = useAgents()
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const { shown, text } = unfolded(deeds)
  return (
    <View style={styles.root} accessibilityLabel={t('Actions')}>
      {text && (
        <Press style={styles.fold} expanded={all} onPress={() => setAll(!all)}>
          <Icon name={all ? 'chevronDown' : 'chevronRight'} size={12} color={colors.muted} />
          <Label kind="footnote" muted>{text}</Label>
        </Press>
      )}
      {(all ? deeds : shown).map((deed) => {
        const { state, detail, input, result, cut } = deed
        const key = deed.id + deed.at
        const expanded = open === key
        const who = agentOf(agents, deed.agent).name
        const helper = deed.agent !== talker
        const name = helper ? `${who}: ${nameDeed(deed)}` : nameDeed(deed)
        const place = threadOf?.(deed)
        const { task, program, subject, leads } = describeDeed(deed, { chat, references, about: place?.chat, nameOf: (id) => agents[id]?.name })
        const go = !leads ? undefined : task ? onTask && (() => onTask(taskId(task.number))) : place?.open
        const toggle = () => setOpen(expanded ? null : key)
        const bad = state === 'failed' || state === 'refused'
        return (
          <View key={key}>
            <View style={styles.line}>
              <Press
                style={[styles.row, go && styles.leads]}
                label={[name, subject, t(deedStates[state])].filter(Boolean).join('. ')}
                expanded={go ? undefined : expanded}
                onPress={go ?? toggle}
              >
                {program !== undefined ? <ToolIcon kind={program} />
                  : place?.chat.main ? <Face agent={LEAD} size={28} variant="flat" />
                    : place ? <ThreadIcon look={place.chat} size={28} />
                      : <View style={styles.tile}><Icon name={iconOf(deed)} size={15} color={colors.muted} /></View>}
                <View style={styles.text}>
                  <Label kind="footnote" muted numberOfLines={1}>{name}</Label>
                  {subject ? <Label kind="footnote" numberOfLines={1} style={styles.subject}>{subject}</Label> : null}
                </View>
                {state === 'working' ? <ActivityIndicator size="small" color={colors.muted} /> : state !== 'done' && (
                  <>
                    <Icon name={signs[state]} size={14} color={bad ? colors.error : colors.ink} />
                    <Label kind="footnote" style={bad && styles.bad}>{t(deedStates[state])}</Label>
                  </>
                )}
                <Icon name={!go && expanded ? 'chevronDown' : 'chevronRight'} size={12} color={colors.muted} />
              </Press>
              {go && technical && (
                <Press style={styles.more} label={t('Technical details')} expanded={expanded} onPress={toggle}>
                  <Icon name="info" size={16} color={colors.muted} />
                </Press>
              )}
            </View>
            {expanded && (
              <View style={styles.work}>
                <Label kind="footnote" muted>{[who, clock(deed.at), t(deedStates[state])].join(' · ')}</Label>
                {(input || detail || result) && (
                  <Technical>
                    <Raw title={t('Input')} text={input || detail} />
                    <Raw title={t('Result')} text={result && state === 'failed' ? fromServer(result) : result} />
                    {cut && <Label kind="footnote" muted>{t('Shortened: long inputs and results are not kept whole.')}</Label>}
                  </Technical>
                )}
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch', gap: 4, paddingHorizontal: 8 },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 8 },
  line: { flexDirection: 'row', alignItems: 'center' },
  row: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingLeft: 8, paddingRight: 12, paddingVertical: 5, borderRadius: 15, borderCurve: 'continuous' },
  leads: { backgroundColor: colors.raised },
  tile: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 8.4, borderCurve: 'continuous', backgroundColor: colors.active },
  text: { flexShrink: 1 },
  subject: { fontWeight: '500' },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  bad: { color: colors.error },
  work: { gap: 10, paddingHorizontal: 8, paddingBottom: 12 },
})
