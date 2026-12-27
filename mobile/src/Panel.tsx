import { Stack } from 'expo-router'
import { type ReactNode, useEffect, useRef } from 'react'
import { Alert, Linking, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { side } from '../../src/design/tokens'
import { fromServer, t } from '../../src/i18n'
import { useTask } from '../../src/lib/useSignIn'
import { Button } from './ui/Button'
import { Label } from './ui/Label'
import { colors } from './theme'

export function Panel({ title, children, large = false }: { large?: boolean; title: string; children: ReactNode }) {
  return <>
    <Stack.Screen options={{ title, headerLargeTitleEnabled: large }} />
    <KeyboardAwareScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" bottomOffset={24}
      contentContainerStyle={{ padding: side + 4, paddingBottom: 60, gap: 26 }}>
      {children}
    </KeyboardAwareScrollView>
  </>
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ gap: 10 }}>
    <Label kind="footnote" muted style={{ marginHorizontal: 14, fontWeight: '600' }} accessibilityRole="header">{title}</Label>
    {children}
  </View>
}

export function Problem({ message }: { message?: string }) {
  return message ? <Label accessibilityRole="alert" style={{ color: colors.danger }}>{fromServer(message)}</Label> : null
}

export function confirm(label: string, action: () => void, note = t('Are you sure? It cannot be undone')) {
  Alert.alert(label, note, [{ text: t('Cancel'), style: 'cancel' }, { text: label, style: 'destructive', onPress: action }])
}

export function Action({ label, work, disabled, danger }: { label: string; work(): Promise<unknown>; disabled?: boolean; danger?: boolean }) {
  const { busy, problem, run } = useTask()
  // A workflow operation can hide its own button before the server replies.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const start = () => void run(async () => {
    try {
      await work()
    } catch (error) {
      if (mounted.current) throw error
      Alert.alert(t('Something went wrong'), fromServer((error as Error).message))
    }
  })
  return <>
    <Button label={label} kind={danger ? 'quiet' : 'raised'} danger={danger} busy={busy} disabled={disabled}
      onPress={() => danger ? confirm(label, start) : start()} />
    <Problem message={problem} />
  </>
}

export function Website({ url, label }: { url: string; label: string }) {
  return <Action label={label} work={() => {
    if (!/^https:\/\//i.test(url)) throw new Error(t('Invalid data.'))
    return Linking.openURL(url)
  }} />
}
