import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { MAIN } from '../../../core/flow.js'
import { fromServer, t } from '../../i18n'
import { linesAt, linesOf, type Play, tokensOf } from '../../lib/flow/typing'
import type { Workflow } from '../../types'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { Icon } from '../../ui/Icon'
import { Press } from '../../ui/Press'
import { Round } from '../../ui/Round'

type Props = {
  workflow: Workflow
  play?: Play
  time: number
  selected: string | null
  onSelect(id: string | null): void
  onSave(files: Record<string, string>, before: Record<string, string>): Promise<unknown>
  onNotice(text: string): void
  onClose?(): void
}

export function Code({ workflow, play, time, selected, onSelect, onSave, onNotice, onClose }: Props) {
  const { files, code, error } = workflow
  const paths = [...new Set([MAIN, ...Object.keys(files).sort(), ...(play ? [play.path] : [])])]
  const [picked, pick] = useState(MAIN)
  const [draft, setDraft] = useState<{ path: string; before: string; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const path = draft?.path ?? play?.path ?? (paths.includes(picked) ? picked : MAIN)
  const text = files[path] ?? ''
  const playing = play?.path === path && !draft ? play : undefined
  const lines = useMemo(() => (playing ? linesAt(playing, time) : linesOf(text).map((text) => ({ text, state: undefined, caret: undefined }))), [playing, playing && time, text])
  const tokens = useMemo(() => tokensOf(lines.map(({ text }) => text)), [lines])
  const area = useRef<HTMLDivElement>(null)

  const last = useRef(play?.path)
  useEffect(() => {
    if (play) last.current = play.path
    else if (last.current) {
      pick(last.current)
      last.current = undefined
    }
  }, [play])
  useLayoutEffect(() => {
    if (!playing) return
    const [box, row] = [area.current, area.current?.querySelector<HTMLElement>('[data-caret]')]
    if (!box || !row) return
    const top = row.offsetTop
    if (top < box.scrollTop + 40 || top > box.scrollTop + box.clientHeight - 80) box.scrollTop = top - box.clientHeight * 0.55
  }, [lines])
  const spot = selected ? code[selected] : undefined
  useEffect(() => {
    if (!spot?.line || play || draft) return
    pick(MAIN)
    requestAnimationFrame(() => area.current?.querySelector(`[data-line="${spot.line}"]`)?.scrollIntoView({ block: 'nearest' }))
  }, [selected])

  const stepAt = (line: number) => (path === MAIN && !playing ? Object.keys(code).find((id) => line >= (code[id].line ?? Infinity) && line <= (code[id].last ?? 0)) : undefined)
  async function save() {
    if (!draft || saving) return
    if (draft.text === draft.before) return setDraft(null)
    setSaving(true)
    try {
      await onSave({ [draft.path]: draft.text }, { [draft.path]: draft.before })
      setDraft(null)
    } catch (problem) {
      onNotice(fromServer((problem as Error).message))
    } finally {
      setSaving(false)
    }
  }
  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
    event.stopPropagation()
    const { key, currentTarget: field } = event
    if (key === 's' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void save()
    } else if (key === 'Tab' && !event.shiftKey) {
      event.preventDefault()
      field.setRangeText('    ', field.selectionStart, field.selectionEnd, 'end')
      setDraft((now) => now && { ...now, text: field.value })
    } else if (key === 'Escape' && draft?.text === draft?.before) setDraft(null)
  }

  return (
    <section className="flow-code" aria-label={t('Code')} data-playing={playing ? '' : undefined}>
      <header>
        <div className="flow-files" role="group" aria-label={t('Files')}>
          {paths.map((one) => (
            <Press key={one} label={one} pressed={one === path} disabled={Boolean(draft) && one !== path} onPress={() => pick(one)}>
              {one}{error?.path === one && <i />}
            </Press>
          ))}
        </div>
        {draft ? (
          <>
            <Button kind="quiet" size="tiny" label={t('Cancel')} disabled={saving} onPress={() => setDraft(null)} />
            <Button size="tiny" label={t('Save')} disabled={saving} onPress={() => void save()} />
          </>
        ) : (
          <>
            <Round size="small" icon="edit" label={t('Edit the file')} disabled={Boolean(play)} onPress={() => setDraft({ path, before: text, text })} />
            {onClose && <Round size="small" icon="close" label={t('Hide the code')} onPress={onClose} />}
          </>
        )}
      </header>
      {draft ? (
        <Field
          multiline
          bare
          autoFocus
          className="command"
          label={path}
          spellCheck={false}
          autoCapitalize="off"
          value={draft.text}
          onChange={({ target }) => setDraft({ ...draft, text: target.value })}
          onKeyDown={keys}
        />
      ) : (
        <div className="flow-lines command" ref={area} tabIndex={0} role="region" aria-label={path}>
          {lines.map(({ state, caret }, index) => {
            const step = stepAt(index + 1)
            return (
              <div
                key={index}
                data-line={index + 1}
                data-state={state}
                data-caret={caret || undefined}
                data-step={(step && step === selected) || undefined}
                data-wrong={(error?.path === path && error.line === index + 1 && !playing) || undefined}
                onClick={step && step !== selected && step !== 'start' ? () => getSelection()?.isCollapsed && onSelect(step) : undefined}
              >
                {tokens[index].map(({ text, kind }, at) => (kind ? <span key={at} data-kind={kind}>{text}</span> : text))}
                {caret && <b aria-hidden="true" />}
                {'\n'}
              </div>
            )
          })}
        </div>
      )}
      {error && !playing && <p className="flow-problem" role="status"><Icon name="warning" size={14} />{error.path}{error.line ? `:${error.line}` : ''} {fromServer(error.text)}</p>}
      <p className="sr-only" role="status">{play ? t('The code is changing: {name}', { name: play.path }) : ''}</p>
    </section>
  )
}
