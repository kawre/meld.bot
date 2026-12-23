import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type CSSProperties } from 'react'
import { t } from '../i18n'
import { type AgentId, useAgent } from '../lib/agents'
import { readAttachment } from '../lib/files'
import { useDictation } from '../lib/useDictation'
import { useDismiss } from '../lib/useDismiss'
import type { Attachment } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { Files } from './Files'

type Props = {
  busy: boolean
  input: React.RefObject<HTMLTextAreaElement | null>
  agent: AgentId
  insertRef: React.Ref<(text: string) => void>
  think: boolean
  onThink(value: boolean): void
  /** Returns false when the message cannot be sent now; the draft stays in the field. */
  onSend(text: string, files: Attachment[]): boolean
  onStop(): void
  onNotice(text: string): void
}

const isTouch = matchMedia('(pointer: coarse)').matches

export function Composer({ busy, input, agent, insertRef, think, onThink, onSend, onStop, onNotice }: Props) {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [menu, setMenu] = useState(false)
  const { name, color } = useAgent(agent)
  const starter = useRef('')
  useImperativeHandle(insertRef, () => (prefix) => {
    const previous = starter.current
    starter.current = prefix
    setText((draft) => prefix + (draft.startsWith(previous) ? draft.slice(previous.length) : draft))
    input.current?.focus()
  }, [])
  const picker = useRef<HTMLInputElement>(null)
  const menuArea = useRef<HTMLDivElement>(null)
  useDismiss(menu, menuArea, () => setMenu(false))
  const canSend = text.trim() !== '' || files.length > 0
  const dictation = useDictation((heard) => setText((now) => (now && !/\s$/.test(now) ? `${now} ` : now) + heard), onNotice)

  // On a phone autofocus would slide the keyboard up right away.
  useEffect(() => {
    if (!isTouch) input.current?.focus()
  }, [])

  function submit() {
    if (!canSend) return
    if (!onSend(text.trim(), files)) return
    if (dictation.listening) dictation.toggle()
    starter.current = ''
    setText('')
    setFiles([])
  }

  async function attach(list: File[]) {
    for (const file of list) {
      try {
        const attachment = await readAttachment(file)
        setFiles((current) => [...current, attachment])
      } catch (error) {
        onNotice((error as Error).message)
      }
    }
  }

  // Files can be dropped anywhere in the window.
  const onDrag = useEffectEvent((event: DragEvent) => {
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    if (event.type === 'drop') void attach([...event.dataTransfer.files])
  })
  useEffect(() => {
    const listener = (event: DragEvent) => onDrag(event)
    addEventListener('dragover', listener)
    addEventListener('drop', listener)
    return () => {
      removeEventListener('dragover', listener)
      removeEventListener('drop', listener)
    }
  }, [])

  function pick(action: () => void) {
    setMenu(false)
    action()
    input.current?.focus()
  }

  return (
    <form
      className="composer"
      style={{ '--accent': color } as CSSProperties}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      {files.length > 0 && (
        <Files files={files} onRemove={(index) => setFiles(files.filter((_, i) => i !== index))} />
      )}
      <div className="composer-row">
        <div className="menu-area" ref={menuArea}>
          <Round kind="soft" icon="add" label={t('Add')} aria-expanded={menu} onPress={() => setMenu(!menu)} />
          {menu && (
            <div className="ui-menu">
              <Row size="small" icon="attach" title={t('Add files')} onPress={() => pick(() => picker.current?.click())} />
              <Row
                size="small"
                icon="think"
                title={think ? t('Turn off longer thinking') : t('Think longer')}
                pressed={think}
                onPress={() => pick(() => onThink(!think))}
              />
            </div>
          )}
        </div>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            void attach([...(event.target.files ?? [])])
            event.target.value = ''
          }}
        />
        {think && (
          <Button
            kind="soft"
            size="tiny"
            label={t('Think longer')}
            about={t('Turn off longer thinking')}
            trail={<Icon name="close" size={12} />}
            onPress={() => onThink(false)}
          />
        )}
        <Field
          bare
          multiline
          ref={input}
          rows={1}
          value={text}
          placeholder={dictation.listening ? t('Listening…') : busy ? t('{name} is working · Add something…', { name }) : t('{name} · Write…', { name })}
          label={t('Message')}
          enterKeyHint={isTouch ? 'enter' : 'send'}
          onChange={(event) => setText(event.target.value)}
          onPaste={(event) => {
            if (event.clipboardData.files.length === 0) return
            event.preventDefault()
            void attach([...event.clipboardData.files])
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || isTouch || event.nativeEvent.isComposing) return
            event.preventDefault()
            submit()
          }}
        />
        {dictation.supported && (
          <Round
            kind={dictation.listening ? 'strong' : 'soft'}
            icon="mic"
            label={dictation.listening ? t('Stop dictating') : t('Dictate')}
            pressed={dictation.listening}
            onPress={dictation.toggle}
          />
        )}
        {busy && (
          <Round key="stop" kind={canSend ? 'soft' : 'accent'} icon="stop" label={t('Stop')} onPress={onStop} />
        )}
        {(!busy || canSend) && (
          <Round key="send" submit kind="accent" icon="send" label={busy ? t('Add to the reply') : t('Send')} disabled={!canSend} />
        )}
      </div>
    </form>
  )
}
