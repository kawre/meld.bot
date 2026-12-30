import { Alert, StyleSheet, View } from 'react-native'
import { t } from '../../src/i18n'
import { isWider, modes } from '../../src/lib/access'
import type { Access } from '../../src/types'
import { useConversations } from './chats'
import { Card } from './ui/Card'
import { Label } from './ui/Label'
import { Row } from './ui/Row'

export function AccessMode({ chat }: { chat?: string }) {
  const { active, access, setAccess, canSetAccess, mirror, status } = useConversations()
  if (!canSetAccess || (!chat && active)) return null
  const saved = chat ? mirror.read().chats.find(({ id }) => id === chat) : undefined
  const mode = chat ? saved?.access ?? 'normal' : access
  const safe = status?.safe ?? false
  const apply = (next: Access) => {
    if (!chat) return setAccess(next)
    mirror.access(chat, next).catch((error: Error) => Alert.alert(t('Something went wrong'), error.message))
  }
  function pick(next: Access) {
    if (next === mode) return
    if (next !== 'full') return apply(next)
    Alert.alert(
      t('Turn on full access?'),
      `${t('In this chat Meld Bot will run commands, use your apps and tokens, and change or delete things without asking you.')}\n\n${t('A page or a file can deceive an agent, so turn this on only for work you would let it do unwatched. You will still see every action in the chat, and you can go back at any time.')}`,
      [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Turn on full access'), style: 'destructive', onPress: () => apply('full') },
      ],
    )
  }
  return (
    <View style={styles.root}>
      <Label kind="subheadline" muted>{t('Permissions in this chat')}</Label>
      <Card divided>
        {modes.map(({ mode: one, name, about }) => (
          <Row key={one} title={t(name)} note={t(about)} selected={one === mode} disabled={!safe && isWider(one, mode)} onPress={() => pick(one)} />
        ))}
      </Card>
      <Label kind="footnote" muted>{safe ? t('Applies to this chat only, also to a reply in progress.') : t('This network is not encrypted, so allow it in the app on your computer.')}</Label>
    </View>
  )
}

const styles = StyleSheet.create({ root: { alignSelf: 'stretch', gap: 6 } })
