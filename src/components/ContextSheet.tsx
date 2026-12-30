import { type PointerEvent, type ToggleEvent, useEffect, useMemo, useRef, useState } from 'react'
import { locale, t } from '../i18n'
import {
  cacheRatio,
  type ContextCategory,
  type ContextReport,
  type ContextTurn,
  contextTone,
  formatDelta,
  formatTokens,
} from '../lib/context'
import { contextPlot, type PlotRange, zoomRange, ZOOM_TURNS } from '../lib/contextPlot'
import type { Spent } from '../types'
import { Empty } from '../ui/Empty'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Sheet } from '../ui/Sheet'
import { ModelIcon } from './ModelIcon'

type Props = {
  report: ContextReport
  filled?: number
  onClose(): void
}

const PAGE_SIZE = 10
const ORDER: ContextCategory[] = ['history', 'attachments', 'tools', 'instructions', 'summary']

function categoryTitle(category: ContextCategory) {
  switch (category) {
    case 'instructions':
      return t('Instructions & skills')
    case 'summary':
      return t('Compacted summary')
    case 'history':
      return t('Conversation history')
    case 'attachments':
      return t('Attachments')
    case 'tools':
      return t('Tools & overhead')
  }
}

function categoryDetail(category: ContextCategory, turn: ContextTurn) {
  switch (category) {
    case 'instructions':
      return t('System prompt and rules')
    case 'summary':
      return turn.compacted > 0
        ? t('{count} older messages summarized', { count: turn.compacted })
        : t('Notes of older messages')
    case 'history':
      return t('{count} messages', { count: turn.counts.messages })
    case 'attachments': {
      const parts: string[] = []
      if (turn.counts.pdfs > 0) parts.push(t('{count} PDF', { count: turn.counts.pdfs }))
      if (turn.counts.images > 0) parts.push(t('{count} img', { count: turn.counts.images }))
      const other = turn.counts.attachments - turn.counts.pdfs - turn.counts.images
      if (other > 0) parts.push(t('{count} files', { count: other }))
      return parts.length > 0 ? parts.join(' · ') : t('Files in this chat')
    }
    case 'tools':
      return turn.counts.deeds > 0
        ? t('{count} tool calls', { count: turn.counts.deeds })
        : t('Tool schemas and runtime')
  }
}

function eventName(turn: ContextTurn) {
  if (turn.compactionKind === 'drop') return t('Context reduced')
  if (turn.compactionKind === 'summary') return t('Compacted')
}

function revealDetails({ currentTarget }: ToggleEvent<HTMLDetailsElement>) {
  if (currentTarget.open) currentTarget.scrollIntoView({ block: 'nearest' })
}

function turnDetails(turn: ContextTurn) {
  const { turnPdfs, turnImages, turnAttachments, deeds } = turn.counts
  const files = turnAttachments - turnPdfs - turnImages
  return [
    eventName(turn),
    turn.modelChanged && t('Switched to {model}', { model: turn.modelName }),
    turnPdfs && t('{count} PDF', { count: turnPdfs }),
    turnImages && t('{count} img', { count: turnImages }),
    files && t('{count} files', { count: files }),
    deeds && t('{count} tools', { count: deeds }),
    turn.estimated && t('Estimated'),
  ].filter(Boolean).join(' · ')
}

export function ContextSheet({ report, filled, onClose }: Props) {
  const loc = locale()
  const { current, turns, totals } = report
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const top = useRef<HTMLDivElement>(null)
  const selected = selectedId ? turns.find(turn => turn.messageId === selectedId) ?? current : current

  if (!selected || !current) {
    return (
      <Sheet title={t('Context window')} onClose={onClose}>
        <div className="ui-sheet-content context-sheet">
          <div className="context-model">
            <ModelIcon provider={report.model.provider} model={report.model.id} size={16} />
            {report.model.name}
          </div>
          <Empty icon="context" text={t('Context growth will appear here after the first reply')} />
        </div>
      </Sheet>
    )
  }

  const latest = selected === current
  const remaining = Math.max(0, selected.limit - selected.used)
  const usage = t('{used} of {limit} tokens', {
    used: selected.used.toLocaleString(loc),
    limit: selected.limit.toLocaleString(loc),
  })
  const select = (turn: ContextTurn) => setSelectedId(turn === current ? null : turn.messageId)
  const event = [
    eventName(selected),
    selected.modelChanged && t('Switched to {model}', { model: selected.modelName }),
  ].filter(Boolean).join(' · ')

  return (
    <Sheet title={t('Context window')} onClose={onClose}>
      <div className="ui-sheet-content context-sheet" ref={top}>
        <section>
          <div className="context-overview" aria-live="polite">
            <strong
              data-tone={contextTone(selected.percent)}
              role="meter"
              aria-label={t('Context window usage')}
              aria-valuemin={0}
              aria-valuemax={selected.limit}
              aria-valuenow={Math.min(selected.limit, selected.used)}
              aria-valuetext={selected.estimated ? `${t('Estimated')} · ${usage}` : usage}
            >
              {selected.estimated && '≈'}{selected.percent}%
            </strong>
            <div>
              {usage}
              <small>
                {selected.estimated ? t('Estimated') : t('Reported by model')}
                {' · '}{t('{left} left', { left: remaining.toLocaleString(loc) })}
              </small>
            </div>
            <span className="context-model">
              <ModelIcon provider={selected.provider} model={selected.model} size={16} />
              {selected.modelName}
            </span>
          </div>
          {selected.window && (
            <small className="context-notice">
              {t('Compacted automatically at {limit}; the model itself holds {window}', { limit: formatTokens(selected.limit, loc), window: formatTokens(selected.window, loc) })}
            </small>
          )}
          {report.modelMismatch && (
            <small className="context-notice">
              {t('Last data is from {from}; current model is {to}', { from: report.modelMismatch.name, to: report.model.name })}
            </small>
          )}
          {turns.length > 1 && (
            <GrowthChart report={report} selected={selected} onSelect={select} />
          )}
          <div className="context-selection">
            <div className="context-navigation">
              {turns.length > 1 && (
                <Round icon="chevronLeft" label={t('Previous turn')} disabled={selected.index === 1} onPress={() => select(turns[selected.index - 2])} />
              )}
              {turns.length > 2 * PAGE_SIZE ? (
                <TurnNumber key={selected.messageId} turns={turns} selected={selected} onSelect={select} />
              ) : t('Turn {n}', { n: selected.index })}
              {turns.length > 1 && (
                <Round icon="chevronRight" label={t('Next turn')} disabled={latest} onPress={() => select(turns[selected.index])} />
              )}
            </div>
            <span className="context-prompt" title={selected.prompt}>{selected.prompt}</span>
            {selected.index > 1 && <span className="context-delta">{formatDelta(selected.delta, loc)}</span>}
            {!latest && <Press className="context-link" onPress={() => select(current)}>{t('Latest')}</Press>}
          </div>
          {event && <small className="context-notice">{event}</small>}
        </section>

        {filled !== undefined && (
          <section className="context-summary">
            <h3>{t('To the chat summary: {percent}%', { percent: filled })}</h3>
            <span className="context-share" role="meter" aria-label={t('To the chat summary: {percent}%', { percent: filled })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={filled}>
              <i style={{ width: `${filled}%` }} />
            </span>
            <small>{t('At 100% Meld Bot sums up the older messages and keeps the latest ones word for word.')}</small>
          </section>
        )}

        <section className="context-breakdown">
          <h3>{t('What uses space')}<small>{t('Estimated split')}</small></h3>
          <ul>
            {ORDER.map(key => {
              const value = selected.breakdown[key]
              if (!value && !(key === 'summary' && selected.compacted)) return null
              const share = 100 * value / Math.max(1, selected.used)
              const detail = categoryDetail(key, selected)
              return (
                <li key={key}>
                  <span>{categoryTitle(key)}<small>{detail}</small></span>
                  <span className="context-share" aria-hidden="true"><i style={{ width: `${share}%` }} /></span>
                  <span>{value.toLocaleString(loc)}</span>
                  <small>{share > 0 && share < 1 ? '<1' : Math.round(share)}%</small>
                </li>
              )
            })}
          </ul>
        </section>

        <div className="context-more">
          {totals.spent && <ModelUsage selected={selected} total={totals.spent} turns={turns.length} />}
          {turns.length > 1 && (
            <TurnHistory
              report={report}
              selected={selected}
              onSelect={turn => {
                select(turn)
                top.current?.scrollTo(0, 0)
                top.current?.querySelector<HTMLElement>('[role="slider"]')?.focus({ preventScroll: true })
              }}
            />
          )}
        </div>
      </div>
    </Sheet>
  )
}

function ModelUsage({ selected, total, turns }: { selected: ContextTurn; total: Spent; turns: number }) {
  const loc = locale()
  const columns: { title: string; spent: Spent }[] = []
  if (selected.spent) columns.push({ title: t('Turn {n}', { n: selected.index }), spent: selected.spent })
  if (!selected.spent || turns > 1) columns.push({ title: t('Whole chat'), spent: total })
  const ratio = cacheRatio(total)
  const share = (spent: Spent) => {
    const percent = cacheRatio(spent)
    return percent === null ? '—' : `${percent}%`
  }
  const rows = [
    { label: t('New input'), value: (s: Spent) => s.input + s.saved },
    { label: t('Cache read'), value: (s: Spent) => s.reused },
    { label: t('Cache share'), value: share },
    { label: t('Output'), value: (s: Spent) => s.output },
    { label: t('Model calls'), value: (s: Spent) => s.calls },
  ]
  return (
    <details onToggle={revealDetails}>
      <summary>
        {t('Model usage')}
        <small>{ratio !== null && t('Chat cache: {percent}%', { percent: ratio })}</small>
        <Icon name="chevronRight" />
      </summary>
      <table>
        <thead>
          <tr><th />{columns.map(({ title }) => <th key={title} scope="col">{title}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(({ label, value }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {columns.map(({ title, spent }) => <td key={title}>{value(spent).toLocaleString(loc)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

type TurnProps = {
  report: ContextReport
  selected: ContextTurn
  onSelect(turn: ContextTurn): void
}

function TurnNumber({ turns, selected, onSelect }: Omit<TurnProps, 'report'> & { turns: ContextTurn[] }) {
  const [value, setValue] = useState(String(selected.index))
  return (
    <label className="context-number">
      {t('Turn')}
      <Field
        bare
        label={t('Go to turn')}
        title={t('Go to turn')}
        inputMode="numeric"
        enterKeyHint="go"
        maxLength={String(turns.length).length}
        style={{ width: `${String(turns.length).length + 0.5}ch` }}
        value={value}
        onFocus={event => event.currentTarget.select()}
        onChange={event => setValue(event.target.value.replace(/\D/g, ''))}
        onBlur={() => {
          const turn = turns[Number(value) - 1]
          setValue(String(selected.index))
          if (turn) onSelect(turn)
        }}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            setValue(String(selected.index))
          }
        }}
      />
    </label>
  )
}

function TurnHistory({ report, selected, onSelect }: TurnProps) {
  const { turns, totals } = report
  const loc = locale()
  const [page, setPage] = useState<number | null>(null)
  const paged = turns.length > 2 * PAGE_SIZE
  useEffect(() => setPage(null), [selected.messageId])
  const last = Math.floor((turns.length - 1) / PAGE_SIZE)
  const current = Math.min(page ?? Math.floor((selected.index - 1) / PAGE_SIZE), last)
  const start = current * PAGE_SIZE
  const visible = paged ? turns.slice(start, start + PAGE_SIZE) : turns

  return (
    <details onToggle={event => {
      if (!event.currentTarget.open) setPage(null)
      revealDetails(event)
    }}>
      <summary>
        {t('By turn')}
        <small>{t('{count} turns', { count: totals.turns })}</small>
        <Icon name="chevronRight" />
      </summary>
      <div className="context-stats">
        {t('Avg / turn')} {formatDelta(totals.avgGrowth, loc)} · {t('Peak')} {formatTokens(totals.maxUsed, loc)}
        {paged && (
          <div className="context-pages">
            <Round icon="chevronLeft" label={t('Earlier turns')} disabled={current === 0} onPress={() => setPage(current - 1)} />
            <span aria-live="polite">{start + 1}–{start + visible.length}</span>
            <Round icon="chevronRight" label={t('Later turns')} disabled={current === last} onPress={() => setPage(current + 1)} />
          </div>
        )}
      </div>
      <ul>
        {visible.map(turn => {
          const details = turnDetails(turn)
          return (
            <li key={turn.messageId}>
              <Press className="context-turn" pressed={turn === selected} onPress={() => onSelect(turn)}>
                <small>{turn.index}</small>
                <span>
                  <span className="context-prompt">{turn.prompt || t('Turn {n}', { n: turn.index })}</span>
                  {details && <small>{details}</small>}
                </span>
                <small>{formatDelta(turn.delta, loc)}</small>
                <span>{turn.estimated && '≈'}{formatTokens(turn.used, loc)}</span>
              </Press>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

function GrowthChart({ report, selected, onSelect }: TurnProps) {
  const { turns } = report
  const limit = selected.limit
  const loc = locale()
  const plot = useRef<HTMLDivElement>(null)
  const touchStart = useRef<number | null>(null)
  const [width, setWidth] = useState(500)
  const [fit, setFit] = useState(true)
  const [hover, setHover] = useState<{ i: number; cluster: number | null } | null>(null)
  const [zoom, setZoom] = useState<PlotRange | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(plot.current!)
    return () => observer.disconnect()
  }, [])

  const last = turns.length - 1
  const index = selected.index - 1
  const canZoom = turns.length > ZOOM_TURNS
  const outside = zoom && (index < zoom.start || index >= zoom.end || zoom.end > turns.length)
  const range = !canZoom ? null : outside ? zoomRange(index, turns.length) : zoom
  if (zoom !== range) setZoom(range)
  const start = range?.start ?? 0
  const { left, right, points, ticks, levels, limitY, segments, markers, canFit, precise, summaries, drops, hasChange, estimated } =
    useMemo(() => contextPlot(turns, width, limit, fit, range), [turns, width, limit, fit, range])
  const active = points[index - start]
  const preview = hover === null ? null : points[hover.i]
  const group = hover?.cluster

  function zoomTo(turn: ContextTurn, lastIndex = turn.index) {
    setHover(null)
    setZoom(zoomRange(turn.index - 1, turns.length, lastIndex - 1))
  }

  function pointAt(clientX: number, clientY: number) {
    const bounds = plot.current!.getBoundingClientRect()
    const x = clientX - bounds.left
    const y = clientY - bounds.top
    const marker = markers.find(point => Math.hypot(point.x - x, point.y - y) <= (point.count > 1 ? 9 : 6))
    if (marker) return { i: marker.turn.index - 1 - start, cluster: marker.count > 1 ? marker.lastIndex : null }
    const end = points.length - 1
    return { i: Math.max(0, Math.min(end, Math.round((x - left) / (right - left) * end))), cluster: null }
  }

  function pick(event: PointerEvent<HTMLDivElement>) {
    const { i, cluster } = pointAt(event.clientX, event.clientY)
    setHover(null)
    onSelect(points[i].turn)
    if (cluster) zoomTo(points[i].turn, cluster)
  }

  return (
    <div className="context-growth">
      <div
        ref={plot}
        className="context-chart"
        tabIndex={0}
        role="slider"
        aria-label={t('Context growth across turns')}
        aria-valuemin={1}
        aria-valuemax={turns.length}
        aria-valuenow={selected.index}
        aria-valuetext={t('Turn {n}', { n: selected.index }) + ' · ' + (selected.estimated ? t('Estimated') + ' ' : '') + selected.used.toLocaleString(loc)}
        onKeyDown={event => {
          const target: Record<string, number> = {
            ArrowLeft: index - 1, ArrowDown: index - 1,
            ArrowRight: index + 1, ArrowUp: index + 1,
            PageUp: index + PAGE_SIZE, PageDown: index - PAGE_SIZE,
            Home: 0, End: last,
          }
          if (!Object.hasOwn(target, event.key)) return
          event.preventDefault()
          setHover(null)
          onSelect(turns[Math.max(0, Math.min(last, target[event.key]))])
        }}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return
          event.currentTarget.setPointerCapture(event.pointerId)
          if (event.pointerType === 'touch') touchStart.current = event.clientX
          else pick(event)
        }}
        onPointerUp={event => {
          if (touchStart.current !== null && event.isPrimary) pick(event)
          touchStart.current = null
        }}
        onPointerCancel={() => { touchStart.current = null }}
        onPointerMove={event => {
          if (!event.isPrimary) return
          if (touchStart.current !== null) {
            if (Math.abs(touchStart.current - event.clientX) < 8) return
            touchStart.current = null
          }
          const hit = pointAt(event.clientX, event.clientY)
          if (event.currentTarget.hasPointerCapture(event.pointerId)) onSelect(points[hit.i].turn)
          else if (event.pointerType === 'mouse' && (hit.i !== hover?.i || hit.cluster !== hover.cluster)) setHover(hit)
        }}
        onPointerLeave={() => setHover(null)}
      >
        <svg width="100%" height="166" aria-hidden="true">
          {levels.map(({ value, y }) => (
            <g key={value}>
              <line className="context-grid" x1={left} x2={right} y1={y} y2={y} />
              <text x={left - 10} y={y + 4} textAnchor="end">{precise ? value.toLocaleString(loc) : formatTokens(value, loc)}</text>
            </g>
          ))}
          {limitY !== null && <line className="context-limit" x1={left} x2={right} y1={limitY} y2={limitY} />}
          {ticks.map(({ x, turn }) => (
            <text key={turn.index} x={x} y={159} textAnchor="middle">{turn.index}</text>
          ))}
          <line className="context-guide" x1={active.x} x2={active.x} y1={14} y2={138} />
          {segments.map(({ path, estimated }, i) => (
            <path key={i} className="context-line" strokeDasharray={estimated ? '4 5' : undefined} d={path} />
          ))}
          {!selected.modelChanged && !selected.compactionKind && <circle className="context-dot" cx={active.x} cy={active.y} r={5} />}
          {preview && preview !== active && !group && <circle className="context-dot" cx={preview.x} cy={preview.y} r={4} />}
          {markers.map(({ x, y, turn, count, lastIndex }) => count > 1 ? (
            <g key={turn.messageId} className="context-cluster" data-active={(selected.index >= turn.index && selected.index <= lastIndex) || undefined}>
              <circle cx={x} cy={y} r={8} />
              <text x={x} y={y + 4} textAnchor="middle">{count}</text>
            </g>
          ) : (
            <rect
              key={turn.messageId}
              className="context-event"
              data-kind={turn.compactionKind ?? undefined}
              data-active={turn === selected || undefined}
              x={x - 3.5} y={y - 3.5} width={7} height={7}
              transform={turn.compactionKind ? `rotate(45 ${x} ${y})` : undefined}
            />
          ))}
        </svg>
        {preview && (preview !== active || group) && (
          <span className="context-preview" style={{ left: Math.max(72, Math.min(width - 72, preview.x)), top: preview.y }}>
            {group
              ? `${t('Zoom in')} · ${preview.turn.index}–${group}`
              : `${t('Turn {n}', { n: preview.turn.index })} · ${preview.turn.estimated ? '≈' : ''}${formatTokens(preview.turn.used, loc)}`}
          </span>
        )}
      </div>
      <div className="context-legend">
        {summaries > 0 && <span className="context-reduction context-compaction">{t('Compactions')} ({summaries})</span>}
        {drops > 0 && <span className="context-reduction">{t('Context reduced')} ({drops})</span>}
        {hasChange && <span>{t('Model change')}</span>}
        {estimated && <span className="context-estimate">{t('Estimated')}</span>}
        {limitY !== null && <span className="context-limit-key">{t('Limit {limit}', { limit: formatTokens(limit, loc) })}</span>}
        {canFit && (
          <Press className="context-link" onPress={() => setFit(!fit)}>
            {fit ? t('To limit') : t('Fit data')}
          </Press>
        )}
        {canZoom && (
          <Press className="context-link" onPress={() => range ? setZoom(null) : zoomTo(selected)}>
            {range ? t('All turns') : t('Zoom in')}
          </Press>
        )}
      </div>
    </div>
  )
}
