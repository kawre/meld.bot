import { ArrowUp, Lightbulb, Mic, Paperclip, Plus, Square, X } from 'lucide-react'
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type CSSProperties } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { readAttachment } from '../lib/files'
import { useDictation } from '../lib/useDictation'
import type { Attachment } from '../types'
import { Files } from './Files'

type Props = {
  busy: boolean
  input: React.RefObject<HTMLTextAreaElement | null>
  onDrafting(value: boolean): void
  agent: AgentId
  insertRef: React.Ref<(text: string) => void>
  think: boolean
  onThink(value: boolean): void
  /** Zwraca false, gdy wiadomości nie można teraz wysłać; szkic zostaje w polu. */
  onSend(text: string, files: Attachment[]): boolean
  onStop(): void
  onNotice(text: string): void
}

const isTouch = matchMedia('(pointer: coarse)').matches

export function Composer({ busy, input, onDrafting, agent, insertRef, think, onThink, onSend, onStop, onNotice }: Props) {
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
  const hasDraft = text.length > 0 || files.length > 0
  useEffect(() => onDrafting(hasDraft), [hasDraft, onDrafting])
  const canSend = text.trim() !== '' || files.length > 0
  const dictation = useDictation((heard) => setText((now) => (now && !/\s$/.test(now) ? `${now} ` : now) + heard), onNotice)

  // Na telefonie autofokus od razu wysuwałby klawiaturę.
  useEffect(() => {
    if (!isTouch) input.current?.focus()
  }, [])

  useEffect(() => {
    if (!menu) return
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !menuArea.current?.contains(event.target as Node)) setMenu(false)
    }
    addEventListener('pointerdown', close)
    addEventListener('keydown', close)
    return () => {
      removeEventListener('pointerdown', close)
      removeEventListener('keydown', close)
    }
  }, [menu])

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

  // Pliki można upuścić w dowolnym miejscu okna.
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
          <button type="button" className="round" aria-label="Dodaj" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <Plus size={19} />
          </button>
          {menu && (
            <div className="menu">
              <button type="button" onClick={() => pick(() => picker.current?.click())}>
                <Paperclip size={16} /> Dodaj pliki
              </button>
              <button type="button" aria-pressed={think} onClick={() => pick(() => onThink(!think))}>
                <Lightbulb size={16} /> {think ? 'Wyłącz przemyślenie' : 'Przemyśl'}
              </button>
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
          <button type="button" className="chip" aria-label="Wyłącz przemyślenie" onClick={() => onThink(false)}>
            Przemyśl <X size={13} />
          </button>
        )}
        <textarea
          ref={input}
          rows={1}
          value={text}
          placeholder={dictation.listening ? 'Słucham…' : busy ? `${name} pracuje · Dopisz…` : `${name} · Napisz…`}
          aria-label="Wiadomość"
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
          <button
            type="button"
            className="round"
            aria-label={dictation.listening ? 'Zakończ dyktowanie' : 'Dyktuj'}
            aria-pressed={dictation.listening}
            onClick={dictation.toggle}
          >
            <Mic size={16} />
          </button>
        )}
        {busy && (
          <button key="stop" type="button" className={canSend ? 'round' : 'round send'} aria-label="Zatrzymaj" title="Zatrzymaj" onClick={onStop}>
            <Square size={12} fill="currentColor" />
          </button>
        )}
        {(!busy || canSend) && (
          <button key="send" type="submit" className="round send" aria-label={busy ? 'Dopisz' : 'Wyślij'} disabled={!canSend}>
            <ArrowUp size={18} strokeWidth={2.25} />
          </button>
        )}
      </div>
    </form>
  )
}
