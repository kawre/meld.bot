import { type ReactNode, useState } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { t } from '../../src/i18n'
import { plainProblem } from '../../src/lib/technical'
import { Notice } from './Notice'
import { colors, type } from './theme'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'

export function Technical({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <View style={styles.root}>
      <Press style={styles.head} expanded={open} onPress={() => setOpen(!open)}>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} color={colors.muted} />
        <Label kind="footnote" muted>{t('Technical details')}</Label>
      </Press>
      {open && children}
    </View>
  )
}

export function Raw({ title, text }: { title?: string; text?: string }) {
  if (!text) return null
  return (
    <View style={styles.part}>
      {title && <Label kind="footnote" muted>{title}</Label>}
      <ScrollView nestedScrollEnabled style={styles.box}>
        <Label selectable style={styles.code}>{text}</Label>
      </ScrollView>
    </View>
  )
}

export function Trouble({ problem }: { problem: string }) {
  const { text, technical } = plainProblem(problem)
  return (
    <>
      <Notice icon="warning" text={text} bad />
      {technical && <View style={styles.details}><Technical><Raw text={technical} /></Technical></View>}
    </>
  )
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  part: { gap: 4 },
  box: { maxHeight: 240, borderRadius: 12, borderCurve: 'continuous', backgroundColor: colors.pressed, paddingHorizontal: 12, paddingVertical: 8 },
  code: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: type.footnote.fontSize, lineHeight: 20 },
  details: { paddingHorizontal: 14 },
})
