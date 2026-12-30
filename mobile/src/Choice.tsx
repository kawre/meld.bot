import { StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { LIMITS } from '../../core/choice.js'
import { control, radius } from '../../src/design/tokens'
import { fromServer, t } from '../../src/i18n'
import { type Choose, useChoice } from '../../src/lib/useChoice'
import type { Choice as Asked } from '../../src/types'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

const heads = {
  waiting: 'Question for you', sending: 'Sending', failed: 'Question for you', answered: 'Answered', closed: 'No longer open',
} as const

export function Choice({ choice, found, onChoose }: { choice: Asked; found?: boolean; onChoose?: Choose }) {
  const { question, kind, options } = choice
  const { state, usable, other, setOther, problem, isPicked, said, filled, pick, confirm, retry } = useChoice(choice, onChoose)
  const many = kind === 'many'
  const over = state === 'answered' || state === 'closed'
  const row = (key: number | string, label: string, description: string | undefined, recommended: boolean, picked: boolean, onPress?: () => void) => {
    const name = [label, recommended && !over && t('Recommended'), description, picked && over && t('Your answer')].filter(Boolean).join(', ')
    const inside = (
      <>
        <View style={[styles.mark, many && !over && styles.box, many && !over && picked && styles.marked]}>
          {picked ? <Icon name="check" size={13} color={many && !over ? colors.paper : colors.ink} /> : null}
        </View>
        <View style={styles.text}>
          <Label muted={over && !picked}>{label}</Label>
          {recommended && !over && <Label kind="footnote" style={styles.tip}>{t('Recommended')}</Label>}
          {description && <Label kind="footnote" muted>{description}</Label>}
        </View>
      </>
    )
    const look = [styles.option, picked && styles.picked]
    return onPress
      ? <Press key={key} label={name} role={many ? 'checkbox' : 'button'} checked={many ? picked : undefined} disabled={!usable} style={look} onPress={onPress}>{inside}</Press>
      : <View key={key} accessible accessibilityLabel={name} style={look}>{inside}</View>
  }
  return (
    <View style={styles.card}>
      <View accessibilityLiveRegion="polite">
        <Label kind="footnote" muted>{t(heads[state])}{many && !over ? ` · ${t('pick any number')}` : ''}</Label>
      </View>
      <Label kind="headline" accessibilityRole="header">{question}</Label>
      {options.map(({ label, description, recommended }, index) => row(index, label, description, Boolean(recommended), isPicked(index), over ? undefined : () => pick(index)))}
      {said && row('said', said, undefined, false, true)}
      {!over && choice.other && (
        <Field label={t('Something else')} placeholder={t('Something else')} value={other} maxLength={LIMITS.other} editable={usable} style={styles.field} onChangeText={setOther} />
      )}
      {!over && (many || filled) && <Button kind={many ? 'strong' : 'soft'} size="medium" label={t(many ? 'Confirm' : 'Send')} disabled={!filled || !usable} onPress={confirm} />}
      {state === 'failed' && (
        <>
          <Label kind="footnote" accessibilityRole="alert" style={styles.error}>{fromServer(problem)}</Label>
          <Button kind="soft" size="medium" icon="retry" label={t('Retry')} onPress={retry} />
        </>
      )}
      {state === 'closed' && <Label kind="footnote" muted>{t('The chat went on without an answer here.')}</Label>}
      {found && <Animated.View pointerEvents="none" entering={FadeIn.duration(160)} exiting={FadeOut.duration(600)} style={styles.found} />}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', gap: 8, padding: 14, borderRadius: 21, borderCurve: 'continuous', backgroundColor: colors.raised },
  found: { ...StyleSheet.absoluteFill, borderWidth: 3, borderColor: colors.accent, borderRadius: 21, borderCurve: 'continuous' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: control.medium, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: colors.edge, borderRadius: radius.medium, borderCurve: 'continuous', backgroundColor: colors.paper },
  picked: { borderColor: colors.ink },
  mark: { alignItems: 'center', justifyContent: 'center', width: 20, height: 20 },
  box: { borderWidth: 1.5, borderColor: colors.muted, borderRadius: 6 },
  marked: { borderColor: colors.ink, backgroundColor: colors.ink },
  text: { flex: 1, gap: 2 },
  tip: { fontWeight: '600' },
  field: { backgroundColor: colors.paper },
  error: { color: colors.error },
})
