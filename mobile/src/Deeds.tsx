import { useState } from 'react'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { fromServer, t } from '../../src/i18n'
import { nameDeed } from '../../src/lib/activity'
import { agentOf, useAgents } from '../../src/lib/agents'
import { deedStates, foldAt, iconOf } from '../../src/lib/deeds'
import type { Deed } from '../../src/types'
import { colors, type } from './theme'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

const signs = { waiting: 'consent', done: 'check', failed: 'warning', refused: 'close' } as const

export function Deeds({ deeds, talker }: { deeds: Deed[]; talker: string }) {
  const agents = useAgents()
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const fold = foldAt(deeds)
  const missed = deeds.slice(0, fold).filter(({ state }) => state === 'failed' || state === 'refused').length
  return (
    <View style={styles.root} accessibilityLabel={t('Actions')}>
      {fold > 0 && (
        <Press style={styles.line} expanded={all} onPress={() => setAll(!all)}>
          <Icon name={all ? 'chevronDown' : 'chevronRight'} size={12} color={colors.muted} />
          <Label kind="subheadline" muted>
            {[t('Earlier actions: {count}', { count: fold }), missed > 0 && t('not done: {count}', { count: missed })].filter(Boolean).join(' · ')}
          </Label>
        </Press>
      )}
      {(all ? deeds : deeds.slice(fold)).map((deed) => {
        const { state, detail, input, result, cut } = deed
        const key = deed.id + deed.at
        const expanded = open === key
        const who = agentOf(agents, deed.agent).name
        const name = nameDeed(deed)
        const helper = deed.agent !== talker
        const bad = state === 'failed' || state === 'refused'
        return (
          <View key={key}>
            <Press
              style={styles.line}
              label={[helper && who, name, detail, t(deedStates[state])].filter(Boolean).join('. ')}
              expanded={expanded}
              onPress={() => setOpen(expanded ? null : key)}
            >
              <Icon name={iconOf(deed)} size={16} color={colors.muted} />
              <View style={styles.text}>
                <Label kind="subheadline" numberOfLines={1} style={styles.name}>{helper ? `${who}: ${name}` : name}</Label>
                {detail ? <Label kind="footnote" muted numberOfLines={1}>{detail}</Label> : null}
              </View>
              {state !== 'done' && <Label kind="footnote" muted={state === 'working'} style={bad && styles.bad}>{t(deedStates[state])}</Label>}
              {state === 'working'
                ? <ActivityIndicator size="small" color={colors.muted} />
                : <Icon name={signs[state]} size={14} color={bad ? colors.error : state === 'waiting' ? colors.ink : colors.muted} />}
            </Press>
            {expanded && (
              <View style={styles.work}>
                <Part title={t('Input')} text={input || detail} />
                <Part title={t('Result')} text={result && state === 'failed' ? fromServer(result) : result} />
                {cut && <Label kind="footnote" muted>{t('Shortened: long inputs and results are not kept whole.')}</Label>}
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

function Part({ title, text }: { title: string; text?: string }) {
  if (!text) return null
  return (
    <View style={styles.part}>
      <Label kind="footnote" muted>{title}</Label>
      <ScrollView nestedScrollEnabled style={styles.box}>
        <Label selectable style={styles.code}>{text}</Label>
      </ScrollView>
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
  part: { gap: 4 },
  box: { maxHeight: 240, borderRadius: 12, borderCurve: 'continuous', backgroundColor: colors.pressed, paddingHorizontal: 12, paddingVertical: 8 },
  code: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: type.footnote.fontSize, lineHeight: 20 },
})
