import { useEffect, useState } from 'react'
import { t } from '../../src/i18n'
import { getThreadNotes, saveThreadNotes } from '../../src/lib/api'
import { factsFrom } from '../../src/lib/facts'
import { useMemory } from '../../src/lib/useMemory'
import type { Chat, ThreadNotes as Notes } from '../../src/types'
import { useConversations } from './chats'
import { Facts, Forgotten } from './Facts'
import { Action, Group, Problem } from './Panel'
import { Field } from './ui/Field'
import { Label } from './ui/Label'

export function ThreadNotes({ chat }: { chat: Chat }) {
  const { connection, online, chats } = useConversations()
  const [notes, setNotes] = useState<Notes>()
  const [gist, setGist] = useState('')
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const { memory, busy, error, forgotten, forget, bringBack } = useMemory(Boolean(online), connection)
  const show = (next: Notes) => {
    setNotes(next)
    setGist(next.gist)
    setText(next.text)
  }
  useEffect(() => {
    let left = false
    getThreadNotes(chat.id, connection).then((next) => left || show(next), (reason: Error) => left || setProblem(reason.message))
    return () => {
      left = true
    }
  }, [chat.id, connection])
  if (problem) return <Problem message={problem} />
  if (!notes) return <Label>{t('Loading…')}</Label>
  const facts = factsFrom(memory, chat.id)
  return <>
    {notes.made ? <>
      <Label muted>{chat.local ? t('What Meld Bot has noted about this thread. Other chats do not see it. You can correct anything.') : t('What Meld Bot has noted about this thread. Other chats look here when you mention it. You can correct anything.')}</Label>
      <Field above label={t('In one sentence')} maxLength={notes.limits.gist} value={gist} onChangeText={setGist} />
      <Field above multiline label={t('Notes')} maxLength={notes.limits.text} value={text} onChangeText={setText} />
      <Label kind="footnote" muted>{t('{used} of {limit} characters', { used: text.length, limit: notes.limits.text })}</Label>
      <Action label={t('Save')} disabled={!online || (gist === notes.gist && text === notes.text)} work={async () => show(await saveThreadNotes(chat.id, { gist, text }, notes, connection))} />
    </> : <Label muted>{notes.on ? t('There are no notes yet. Meld Bot writes them a few minutes after you talk here.') : t('This server has no safe place for memory, so Meld Bot only knows what is said in a chat and in the instructions.')}</Label>}
    {memory?.on && <Group title={t('In the shared memory from here')}>
      {facts.length > 0
        ? <Facts facts={facts} chats={chats} busy={busy || !online} onForget={(facts) => void forget(facts)} />
        : <Label muted>{chat.local ? t('Nothing. This thread is kept to itself.') : t('Nothing yet. Lasting facts about you go there, and every chat knows them.')}</Label>}
      <Forgotten count={forgotten} busy={busy} onUndo={() => void bringBack()} />
      <Problem message={error} />
    </Group>}
  </>
}
