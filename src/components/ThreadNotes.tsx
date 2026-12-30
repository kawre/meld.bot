import { useEffect, useState } from 'react'
import { fromServer, t } from '../i18n'
import { getThreadNotes, saveThreadNotes } from '../lib/api'
import { factsFrom, factsOnlyFrom } from '../lib/facts'
import { useMemory } from '../lib/useMemory'
import type { Chat, ThreadNotes as Notes } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'
import { Facts, Forgotten } from './Facts'
import { SaveForm } from './SaveForm'

export function ThreadNotes({ chat, chats, online, onClose }: { chat: Chat; chats: Chat[]; online: boolean; onClose(): void }) {
  const [notes, setNotes] = useState<Notes>()
  const [gist, setGist] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const { memory, busy, error: problem, forgotten, forget, bringBack } = useMemory(online)
  const show = (next: Notes) => {
    setNotes(next)
    setGist(next.gist)
    setText(next.text)
  }
  useEffect(() => {
    let left = false
    getThreadNotes(chat.id).then((next) => left || show(next), (reason: Error) => left || setError(reason.message))
    return () => {
      left = true
    }
  }, [chat.id])
  const facts = factsFrom(memory, chat.id)
  const shared = (
    <section className="thread-facts">
      <h3>{t('In the shared memory from here')}</h3>
      {facts.length > 0
        ? <Facts facts={facts} chats={chats} busy={busy || !online} onForget={(facts) => void forget(facts)} />
        : <p>{chat.local ? t('Nothing. This thread is kept to itself.') : t('Nothing yet. Lasting facts about you go there, and every chat knows them.')}</p>}
      <Forgotten count={forgotten} busy={busy} onUndo={() => void bringBack()} />
      {problem && <p className="error" role="alert">{fromServer(problem)}</p>}
    </section>
  )
  return (
    <Sheet title={t('Notes: {title}', { title: chat.title })} onClose={onClose}>
      {!notes ? (
        <div className="ui-sheet-content">
          {error ? <p className="error" role="alert">{fromServer(error)}</p> : <div className="loading"><Spinner label={t('Loading…')} /></div>}
        </div>
      ) : !notes.made ? (
        <div className="ui-sheet-content">
          <p>{notes.on ? t('There are no notes yet. Meld Bot writes them a few minutes after you talk here.') : t('This server has no safe place for memory, so Meld Bot only knows what is said in a chat and in the instructions.')}</p>
          {memory?.on && shared}
        </div>
      ) : (
        <SaveForm action={t('Save')} disabled={!online || (gist === notes.gist && text === notes.text)} onSave={async () => show(await saveThreadNotes(chat.id, { gist, text }, notes))}>
          <p>{chat.local ? t('What Meld Bot has noted about this thread. Other chats do not see it. You can correct anything.') : t('What Meld Bot has noted about this thread. Other chats look here when you mention it. You can correct anything.')}</p>
          <Field above label={t('In one sentence')} maxLength={notes.limits.gist} value={gist} onChange={({ target }) => setGist(target.value)} />
          <Field above multiline label={t('Notes')} rows={6} maxLength={notes.limits.text} value={text} onChange={({ target }) => setText(target.value)} />
          <small className="memory-size">{t('{used} of {limit} characters', { used: text.length, limit: notes.limits.text })}</small>
          {memory?.on && shared}
        </SaveForm>
      )}
    </Sheet>
  )
}

export function LeftFacts({ chat, title, chats, online, onClose }: { chat: string; title: string; chats: Chat[]; online: boolean; onClose(): void }) {
  const { memory, busy, error, forgotten, forget, bringBack } = useMemory(online)
  const facts = factsOnlyFrom(memory, chat)
  return (
    <Sheet title={t('Remembered from: {title}', { title })} onClose={onClose}>
      <div className="ui-sheet-content">
        <p>{t('The thread is gone, but Meld Bot still knows this in every chat. Leave it or tell it to forget.')}</p>
        {!memory && !error && <div className="loading"><Spinner label={t('Loading…')} /></div>}
        <Facts facts={facts} chats={chats} busy={busy || !online} onForget={(facts) => void forget(facts)} />
        <Forgotten count={forgotten} busy={busy} onUndo={() => void bringBack()} />
        {error && <p className="error" role="alert">{fromServer(error)}</p>}
      </div>
      <div className="ui-sheet-actions">
        {facts.length > 0
          ? <Button label={t('Forget all')} busy={busy} disabled={!online} onPress={() => void forget(facts.map(({ text }) => text))} />
          : <Button label={t('Close')} onPress={onClose} />}
      </div>
    </Sheet>
  )
}
