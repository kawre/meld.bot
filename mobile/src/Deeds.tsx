import { useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { fromServer, locale, t } from '../../src/i18n'
import { nameDeed } from '../../src/lib/activity'
import { agentOf, useAgents } from '../../src/lib/agents'
import { deedStates, foldAt, foldText, iconOf, plainDetail } from '../../src/lib/deeds'
import type { Deed } from '../../src/types'
import { Raw, Technical } from './Technical'
import { colors } from './theme'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

const signs = { waiting: 'consent', done: 'check', failed: 'warning', refused: 'close' } as const

const clock = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export function Deeds({ deeds, talker }: { deeds: Deed[]; talker: string }) {
  const agents = useAgents()
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const fold = foldAt(deeds)
  return (
    <View style={styles.root} accessibilityLabel={t('Actions')}>
      {fold > 0 && (
        <Press style={styles.line} expanded={all} onPress={() => setAll(!all)}>
          <Icon name={all ? 'chevronDown' : 'chevronRight'} size={12} color={colors.muted} />
          <Label kind="subheadline" muted>
            {foldText(deeds)}
          </Label>
        </Press>
      )}
      {(all ? deeds : deeds.slice(fold)).map((deed) => {
        const { state, detail, input, result, cut } = deed
        const key = deed.id + deed.at
        const expanded = open === key
        const who = agentOf(agents, deed.agent).name
        const name = nameDeed(deed)
        const plain = plainDetail(deed)
        const helper = deed.agent !== talker
        const bad = state === 'failed' || state === 'refused'
        return (
          <View key={key}>
            <Press
              style={styles.line}
              label={[helper && who, name, plain, t(deedStates[state])].filter(Boolean).join('. ')}
              expanded={expanded}
              onPress={() => setOpen(expanded ? null : key)}
            >
              <Icon name={iconOf(deed)} size={16} color={colors.muted} />
              <View style={styles.text}>
                <Label kind="subheadline" numberOfLines={1} style={styles.name}>{helper ? `${who}: ${name}` : name}</Label>
                {plain ? <Label kind="footnote" muted numberOfLines={1}>{plain}</Label> : null}
              </View>
              {state !== 'done' && <Label kind="footnote" muted={state === 'working'} style={bad && styles.bad}>{t(deedStates[state])}</Label>}
              {state === 'working'
                ? <ActivityIndicator size="small" color={colors.muted} />
                : <Icon name={signs[state]} size={14} color={bad ? colors.error : state === 'waiting' ? colors.ink : colors.muted} />}
            </Press>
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
  root: { alignSelf: 'stretch', paddingVertical: 3, borderRadius: 21, borderCurve: 'continuous', backgroundColor: colors.raised },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 14, paddingVertical: 4 },
  text: { flex: 1 },
  name: { fontWeight: '500' },
  bad: { color: colors.error },
  work: { gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
})
