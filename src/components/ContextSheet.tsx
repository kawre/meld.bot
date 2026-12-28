import { type ToggleEvent, useEffect, useRef, useState } from 'react'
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
import type { Spent } from '../types'
import { Empty } from '../ui/Empty'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Sheet } from '../ui/Sheet'
import { ModelIcon } from './ModelIcon'

type Props = {
  report: ContextReport
  onClose(): void
}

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

export function ContextSheet({ report, onClose }: Props) {
  const loc = locale()
  const { current, turns, totals } = report
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const top = useRef<HTMLDivElement>(null)
  const selected = selectedId ? turns.find(turn => turn.messageId === selectedId) ?? current : current

  if (!selected || !current) {
    return (
      <Sheet title={t('Context window')} onClose={onClose}>
        <div className="ui-sheet-content">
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
              {t('Turn {n}', { n: selected.index })}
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
            <details onToggle={revealDetails}>
              <summary>
                {t('By turn')}
                <small>{t('{count} turns', { count: totals.turns })}</small>
                <Icon name="chevronRight" />
              </summary>
              <div className="context-stats">
                {t('Avg / turn')} {formatDelta(totals.avgGrowth, loc)} · {t('Peak')} {formatTokens(totals.maxUsed, loc)}
              </div>
              <ul>
                {turns.map(turn => {
                  const details = turnDetails(turn)
                  return (
                    <li key={turn.messageId}>
                      <Press
                        className="context-turn"
                        pressed={turn === selected}
                        onPress={() => {
                          select(turn)
                          top.current?.scrollTo(0, 0)
                          top.current?.querySelector<HTMLElement>('[role="slider"]')?.focus({ preventScroll: true })
                        }}
                      >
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

type ChartProps = {
  report: ContextReport
  selected: ContextTurn
  onSelect(turn: ContextTurn): void
}

function GrowthChart({ report, selected, onSelect }: ChartProps) {
  const { turns, totals } = report
  const limit = selected.limit
  const loc = locale()
  const plot = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(500)
  const [fit, setFit] = useState(true)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(plot.current!)
    return () => observer.disconnect()
  }, [])

  const canFit = totals.maxUsed > 0 && totals.maxUsed < limit * 0.72
  const step = 10 ** Math.floor(Math.log10(Math.max(1, totals.maxUsed / 4)))
  const ceiling = canFit && fit ? Math.ceil(totals.maxUsed / (4 * step)) * 4 * step : Math.max(limit, totals.maxUsed)
  const last = turns.length - 1
  const left = 46
  const right = Math.max(left + 1, width - 14)
  const bottom = 138
  const x = (index: number) => left + index / last * (right - left)
  const y = (value: number) => bottom - value / ceiling * 124
  const spacing = Math.max(32, 14 * String(turns.length).length)
  const targetStride = Math.max(1, last * Math.max(54, spacing) / (right - left))
  const unit = 10 ** Math.floor(Math.log10(targetStride))
  const stride = unit * ([1, 2, 3, 5].find(n => n * unit >= targetStride) ?? 10)
  const ticks = [0]
  for (let i = stride - 1; i < last; i += stride) {
    if (x(i) - left >= spacing && right - x(i) >= spacing) ticks.push(i)
  }
  ticks.push(last)
  const points = turns.map((turn, i) => ({ x: x(i), y: y(turn.used), turn }))
  const active = points[selected.index - 1]
  const preview = hover === null ? null : points[hover]
  const segments: { estimated: boolean; path: string }[] = []
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]
    const to = points[i]
    const estimated = from.turn.estimated || to.turn.estimated
    if (segments.at(-1)?.estimated !== estimated) segments.push({ estimated, path: `M${from.x} ${from.y}` })
    segments[segments.length - 1].path += ` L${to.x} ${to.y}`
  }
  const hasDrop = turns.some(turn => turn.compactionKind === 'drop')
  const hasChange = turns.some(turn => turn.modelChanged)

  function indexAt(clientX: number) {
    const offset = clientX - plot.current!.getBoundingClientRect().left
    return Math.max(0, Math.min(last, Math.round((offset - left) / (right - left) * last)))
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
          const index = selected.index - 1
          const target: Record<string, number> = {
            ArrowLeft: index - 1, ArrowDown: index - 1,
            ArrowRight: index + 1, ArrowUp: index + 1,
            Home: 0, End: last,
          }
          if (!Object.hasOwn(target, event.key)) return
          event.preventDefault()
          setHover(null)
          onSelect(turns[Math.max(0, Math.min(last, target[event.key]))])
        }}
        onPointerDown={event => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          setHover(null)
          onSelect(turns[indexAt(event.clientX)])
        }}
        onPointerMove={event => {
          const index = indexAt(event.clientX)
          if (event.currentTarget.hasPointerCapture(event.pointerId)) onSelect(turns[index])
          else if (event.pointerType === 'mouse') setHover(index)
        }}
        onPointerLeave={() => setHover(null)}
      >
        <svg width="100%" height="166" aria-hidden="true">
          {[0, 1, 2, 3, 4].map(i => {
            const tick = i * ceiling / 4
            return (
              <g key={i}>
                <line className="context-grid" x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
                <text x={left - 10} y={y(tick) + 4} textAnchor="end">{formatTokens(tick, loc)}</text>
              </g>
            )
          })}
          {limit < ceiling && (
            <line className="context-limit" x1={left} x2={right} y1={y(limit)} y2={y(limit)} />
          )}
          {ticks.map(i => (
            <text key={i} x={x(i)} y={159} textAnchor={i === last && turns.length >= 1000 ? 'end' : 'middle'}>{turns[i].index}</text>
          ))}
          <line className="context-guide" x1={active.x} x2={active.x} y1={14} y2={bottom} />
          {segments.map(({ path, estimated }, i) => (
            <path key={i} className="context-line" strokeDasharray={estimated ? '4 5' : undefined} d={path} />
          ))}
          {points.map(({ x, y, turn }) => (
            turn.compactionKind || turn.modelChanged ? (
              <rect
                key={turn.messageId}
                className="context-event"
                data-active={turn === selected || undefined}
                x={x - 3.5} y={y - 3.5} width={7} height={7}
                transform={turn.compactionKind ? `rotate(45 ${x} ${y})` : undefined}
              />
            ) : null
          ))}
          {!selected.modelChanged && !selected.compactionKind && <circle className="context-dot" cx={active.x} cy={active.y} r={5} />}
          {preview && preview !== active && <circle className="context-dot" cx={preview.x} cy={preview.y} r={4} />}
        </svg>
        {preview && preview !== active && (
          <span className="context-preview" style={{ left: Math.max(72, Math.min(width - 72, preview.x)), top: preview.y }}>
            {t('Turn {n}', { n: preview.turn.index })} · {preview.turn.estimated && '≈'}{formatTokens(preview.turn.used, loc)}
          </span>
        )}
      </div>
      <div className="context-legend">
        {totals.compactions > 0 && (
          <span className="context-reduction">
            {hasDrop ? t('Context reduced') : t('Compactions')} ({totals.compactions})
          </span>
        )}
        {hasChange && <span>{t('Model change')}</span>}
        {turns.some(turn => turn.estimated) && <span className="context-estimate">{t('Estimated')}</span>}
        {limit < ceiling && <span className="context-limit-key">{t('Limit {limit}', { limit: formatTokens(limit, loc) })}</span>}
        {canFit && (
          <Press className="context-link" onPress={() => setFit(!fit)}>
            {fit ? t('To limit') : t('Fit data')}
          </Press>
        )}
      </div>
    </div>
  )
}
