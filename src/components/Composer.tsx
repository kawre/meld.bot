import { useDictationStatus } from '../lib/useDictationStatus.ts'
import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { t } from '../i18n'
import { type AgentId, useAgent } from '../lib/agents'
import { useWriting } from '../lib/attention'
import { encode, readAttachment } from '../lib/files'
import { addAttachments, isPdf, isUnread } from '../lib/pdf'
import { drawWaveform, nextBar, WAVE } from '../lib/dictation.ts'
import { useDictation } from '../lib/useDictation'
import { useDismiss } from '../lib/useDismiss'
import { useUnsaved } from '../lib/unsaved'
import { markSpoken, type Span, splitSpoken } from '../lib/spokenText'
import { swapSpoken } from '../lib/wav'
import type { Attachment, Skill } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'
import { slugOf } from '../../core/skills.js'
import { Files } from './Files'
import { SkillMenu, type SkillMenuHandle } from './SkillMenu'

type Props = {
  busy: boolean
  input: React.RefObject<HTMLTextAreaElement | null>
  insertRef: React.Ref<(text: string) => void>
  /** Who answers here; Meld Bot unless it is the workflow editor. */
  agent?: AgentId
  skills?: Skill[]
  /** Opens the skills; missing when they cannot be changed. */
  onSkills?(): void
  /** What the agent thinks the user may want to write next. */
  suggestion?: string
  dictation?: boolean
  slot?: string
  think: boolean
  onThink(value: boolean): void
  /** Returns false when the message cannot be sent now; the draft stays in the field. */
  onSend(text: string, files: Attachment[]): boolean
  onStop(): void
  onNotice(text: string): void
}

const isTouch = matchMedia('(pointer: coarse)').matches
const INLINE_PAD = 8
const CARET_BUFFER = 8
const MIN_SUGGESTION_WIDTH = 96

let measureCanvas: CanvasRenderingContext2D | null | undefined
function measureText(value: string, font: string) {
  if (typeof document === 'undefined') return 0
  if (measureCanvas === undefined) measureCanvas = document.createElement('canvas').getContext('2d')
  if (!measureCanvas) return 0
  measureCanvas.font = font
  return measureCanvas.measureText(value).width
}

function fontOf(el: HTMLElement) {
  const style = getComputedStyle(el)
  return style.font || `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
}

export function shouldStackComposer(text: string, placeholder: string, inlineBudget: number, measure: (value: string) => number): boolean {
  if (text.includes('\n')) return true
  const content = text || placeholder
  if (!content) return false
  if (inlineBudget <= 0) return true
  return measure(content.replaceAll('\t', '        ')) > inlineBudget
}

export function suggestionBreak(text: string, width: number, measure: (value: string) => number) {
  if (width <= 0 || measure(text) <= width) return 0
  const parts = Array.from(new Intl.Segmenter().segment(text))
  let low = 0
  let high = parts.length
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    if (measure(text.slice(0, parts[mid].index)) <= width) low = mid
    else high = mid
  }
  const end = parts[low].index
  const space = text.lastIndexOf(' ', end)
  return space > 0 ? space : end
}

function Waveform({ level }: { level: React.RefObject<number | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let bars: number[] = []
    let since = performance.now()
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw)
      const { clientWidth, clientHeight } = element
      if (now - since >= WAVE.step) {
        since = now - since > 4 * WAVE.step ? now : since + WAVE.step
        bars = [...bars, nextBar(bars, level.current ?? 0)].slice(-clientWidth)
        if (level.current !== null) level.current = 0
      }
      const width = Math.round(clientWidth * devicePixelRatio)
      const height = Math.round(clientHeight * devicePixelRatio)
      if (element.width !== width) element.width = width
      if (element.height !== height) element.height = height
      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
      context.fillStyle = getComputedStyle(element).color
      drawWaveform(context, bars, clientWidth, clientHeight, still ? 1 : Math.min(1, (now - since) / WAVE.step), devicePixelRatio)
    })
    return () => cancelAnimationFrame(frame)
  }, [level])
  return <canvas ref={canvas} className="dictation-wave" aria-hidden="true" />
}

function SpokenInk({ ref, text, spoken, settling }: { ref: React.Ref<HTMLDivElement>; text: string; spoken: readonly Span[]; settling: boolean }) {
  let word = 0
  return (
    <div ref={ref} className="composer-ink" data-settling={settling || undefined} aria-hidden="true">
      {splitSpoken(text, spoken).map((piece, index) => piece.spoken
        ? piece.text.split(/(\s+)/).filter(Boolean).map((part) => /\s/.test(part) ? part : <span key={`word-${word++}`} data-spoken>{part}</span>)
        : <span key={`typed-${index}`}>{piece.text}</span>)}
      {text.endsWith('\n') && '\u200b'}
    </div>
  )
}

export function Composer({ busy, input, agent, insertRef, skills = [], onSkills, suggestion, slot, dictation: service = false, think, onThink, onSend, onStop, onNotice }: Props) {
  const [{ text, spoken }, setDraft] = useState<{ text: string; spoken: readonly Span[] }>({ text: '', spoken: [] })
  function setText(change: string | ((text: string) => string), heard = false) {
    setDraft((now) => {
      const next = typeof change === 'string' ? change : change(now.text)
      return { text: next, spoken: markSpoken(now.spoken, now.text, next, heard) }
    })
  }
  const [files, setFiles] = useState<Attachment[]>([])
  const latestFiles = useRef(files)
  function editFiles(change: (files: Attachment[]) => Attachment[]) {
    latestFiles.current = change(latestFiles.current)
    setFiles(latestFiles.current)
  }
  const [menu, setMenu] = useState(false)
  const [stacked, setStacked] = useState(false)
  const { name, color } = useAgent(agent)
  useWriting(input, text)
  const starter = useRef('')
  useImperativeHandle(insertRef, () => (prefix) => {
    const previous = starter.current
    starter.current = prefix
    setText((draft) => prefix + (draft.startsWith(previous) ? draft.slice(previous.length) : draft))
    input.current?.focus()
  }, [])
  const picker = useRef<HTMLInputElement>(null)
  const menuArea = useRef<HTMLDivElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const inkRef = useRef<HTMLDivElement>(null)
  const startRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  useDismiss(menu, menuArea, () => setMenu(false))
  const skillMenu = useRef<SkillMenuHandle>(null)
  /** The text for which the skill menu was closed with Esc. */
  const [closed, setClosed] = useState<string | null>(null)
  const slash = text === closed ? undefined : /^\/(\S*)$/.exec(text)?.[1]
  const caret = useRef<number | null>(null)
  function hear(heard: string, before: string) {
    const field = input.current
    caret.current = field && document.activeElement === field && field.selectionEnd < field.value.length ? field.selectionEnd : null
    setText((now) => swapSpoken(now, before, heard), true)
  }
  const dictation = useDictation(service, hear, (heard) => setText((now) => swapSpoken(now, heard, '')), onNotice, slot, submit)
  const { message, elapsed } = useDictationStatus(dictation)
  const [dictating, setDictating] = useState<'opening' | 'open'>()
  if (Boolean(message) !== Boolean(dictating)) setDictating(message ? (stacked ? 'open' : 'opening') : undefined)
  useUnsaved(text !== '' || files.length > 0 || dictation.listening || dictation.holding)
  const canSend = !files.some(isUnread) && (dictation.listening || (!dictation.holding && (text.trim() !== '' || files.length > 0)))
  const suggestionRef = useRef<HTMLDivElement>(null)
  const [split, setSplit] = useState(0)
  const hint = !busy && !text && files.length === 0 && !dictation.holding ? suggestion : undefined
  const placeholder = message ? message : hint ? '' : busy ? t('{name} is working · Add something…', { name }) : t('{name} · Write…', { name })

  function alignInk() {
    const [ink, field] = [inkRef.current, input.current]
    if (!ink || !field) return
    ink.style.width = `${field.clientWidth}px`
    ink.scrollTop = field.scrollTop
  }

  const measureLayout = useEffectEvent(() => {
    alignInk()
    const row = rowRef.current
    const start = startRef.current
    const end = endRef.current
    const field = input.current
    if (!row || !start || !end || !field || row.clientWidth === 0) return
    const gap = parseFloat(getComputedStyle(row).columnGap) || 6
    const budget = row.clientWidth - start.offsetWidth - end.offsetWidth - 2 * gap - INLINE_PAD - CARET_BUFFER
    const preview = suggestionRef.current
    if (hint && preview) {
      const font = fontOf(preview)
      const width = preview.clientWidth - (preview.querySelector('button')?.offsetWidth ?? 0)
      setSplit(suggestionBreak(hint, width, value => measureText(value, font)))
    }
    setStacked(hint ? budget < MIN_SUGGESTION_WIDTH : shouldStackComposer(text, placeholder, budget, (value) => measureText(value, fontOf(field))))
  })

  useLayoutEffect(() => {
    const field = input.current
    if (!dictation.listening || !field) return
    if (caret.current === null) field.scrollTop = field.scrollHeight
    else field.setSelectionRange(caret.current, caret.current)
    caret.current = null
  }, [text, stacked])

  useLayoutEffect(alignInk)

  useLayoutEffect(() => {
    measureLayout()
  }, [text, placeholder, think, hint, stacked, busy, canSend, dictation.supported, dictation.listening, dictation.working])

  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measureLayout()) : null
    observer?.observe(row)
    let cancelled = false
    void document.fonts?.ready.then(() => {
      if (!cancelled) measureLayout()
    })
    return () => {
      cancelled = true
      observer?.disconnect()
    }
  }, [])

  // On a phone autofocus would slide the keyboard up right away.
  useEffect(() => {
    if (!isTouch) input.current?.focus()
  }, [])

  function accept(hint: string) {
    setText(hint)
    input.current?.focus()
  }

  function submit() {
    if (!canSend || latestFiles.current !== files) return
    if (dictation.listening) return dictation.stop(true)
    if (!onSend(text.trim(), files)) return
    starter.current = ''
    setText('')
    editFiles(() => [])
  }

  function attach(list: File[]) {
    // A PDF shows right away, because reading it takes a moment.
    return addAttachments(list.map((file) => isPdf(file)
      ? { pdf: file, encode: () => encode(file) }
      : { name: file.name, read: () => readAttachment(file) }), {
      edit: editFiles,
      onRefuse: ({ message }) => onNotice(message),
      onWarn: (_, warning) => onNotice(warning),
    })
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
      data-stacked={stacked || Boolean(message) || undefined}
      data-dictating={dictating}
      style={{ '--accent': color } as CSSProperties}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      {slash !== undefined && (
        <SkillMenu
          ref={skillMenu}
          skills={skills}
          query={slash}
          onPick={(skill) => {
            setText(`/${slugOf(skill.name)} `)
            input.current?.focus()
          }}
          onClose={() => setClosed(text)}
        />
      )}
      {files.length > 0 && (
        <Files files={files} onRemove={(index) => editFiles((current) => current.filter((file) => file !== files[index]))} />
      )}
      <div className="composer-row" data-suggestion={Boolean(hint) || undefined} ref={rowRef}>
        <div className="composer-start" ref={startRef}>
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
                {skills.length > 0 ? (
                  <Row size="small" icon="skill" title={t('Use a skill')} onPress={() => pick(() => {
                    setClosed(null)
                    setText('/')
                  })} />
                ) : onSkills && (
                  <Row size="small" icon="skill" title={t('Add a skill')} onPress={() => {
                    setMenu(false)
                    onSkills()
                  }} />
                )}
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
        </div>
        <div className="composer-text" data-spoken={spoken.length > 0 || undefined}>
          <Field
            bare
            multiline
            ref={input}
            rows={1}
            value={text}
            placeholder={placeholder}
            label={t('Message')}
            enterKeyHint={isTouch ? 'enter' : 'send'}
            onChange={(event) => setText(event.target.value)}
            onScroll={alignInk}
            onPaste={(event) => {
              if (event.clipboardData.files.length === 0) return
              event.preventDefault()
              void attach([...event.clipboardData.files])
            }}
            onKeyDown={(event) => {
              if (!event.nativeEvent.isComposing && skillMenu.current?.onKey(event)) return
              // Tab moves on as usual once the hint is in the field.
              if (hint && event.key === 'Tab' && !event.shiftKey) {
                event.preventDefault()
                return accept(hint)
              }
              if (event.key !== 'Enter' || event.shiftKey || isTouch || event.nativeEvent.isComposing) return
              event.preventDefault()
              submit()
            }}
          />
          {hint && isTouch && (
            <Press className="suggestion-touch" onPress={() => accept(hint)}>{hint}</Press>
          )}
          {hint && !isTouch && (
            <div className="composer-suggestion" ref={suggestionRef}>
              {split > 0 && <span aria-hidden="true">{hint.slice(0, split)}</span>}
              <div>
                <span aria-hidden="true">{hint.slice(split).trimStart()}</span>
                <Press label={`${t('Use the suggested message')}: ${hint}`} title={`Tab · ${hint}`} onPress={() => accept(hint)}>
                  <kbd>Tab</kbd>
                </Press>
              </div>
            </div>
          )}
          {spoken.length > 0 && <SpokenInk ref={inkRef} text={text} spoken={spoken} settling={dictation.working} />}
        </div>
        {message && (
          <div className="dictation-voice">
            <span role="status" className={elapsed || !text ? 'sr-only' : undefined}>{message}</span>
            {elapsed && <Waveform level={dictation.level} />}
            {elapsed && <time>{elapsed}</time>}
          </div>
        )}
        <div className="composer-end" ref={endRef}>
          {hint && isTouch && <Button kind="soft" size="tiny" label={t('Use')} onPress={() => accept(hint)} />}
          {dictation.supported && (
            <Round
              kind="soft"
              className="dictation-toggle"
              icon={dictation.listening ? 'stop' : 'mic'}
              label={dictation.working ? t('Turning speech into text…') : dictation.listening ? t('Stop dictating') : t('Dictate')}
              busy={dictation.holding && !dictation.listening}
              pressed={dictation.listening}
              onPress={dictation.toggle}
            />
          )}
          {busy && (
            <Round key="stop" kind={canSend ? 'soft' : 'accent'} icon="stop" label={t('Stop')} onPress={onStop} />
          )}
          {!hint && (!busy || canSend) && (
            <Round key="send" submit kind={dictation.listening ? 'strong' : 'accent'} icon="send" label={busy ? t('Add to the reply') : t('Send')} disabled={!canSend} />
          )}
        </div>
      </div>
    </form>
  )
}
