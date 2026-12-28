import { useId, useState } from 'react'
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
import { Button } from '../ui/Button'
import { Empty } from '../ui/Empty'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Sheet } from '../ui/Sheet'
import { ModelIcon } from './ModelIcon'

type Props = {
  report: ContextReport
  onClose(): void
}

const CHART = { width: 560, height: 184, left: 48, right: 544, top: 18, bottom: 148 }
const ORDER: ContextCategory[] = ['instructions', 'summary', 'history', 'attachments', 'tools']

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

function deltaTone(turn: ContextTurn) {
  if (turn.delta < 0) return 'good'
  if (turn.delta >= Math.max(15_000, turn.limit * 0.12)) return 'warn'
  return 'neutral'
}

export function ContextSheet({ report, onClose }: Props) {
  const loc = locale()
  const gradientId = useId()
  const [selectedIndex, setSelectedIndex] = useState(() => Math.max(0, report.turns.length - 1))
  const [scale, setScale] = useState<'limit' | 'fit'>('limit')

  const { turns, current, totals } = report
  const safeIndex = turns.length > 0 ? Math.min(selectedIndex, turns.length - 1) : -1
  const selected = safeIndex >= 0 ? turns[safeIndex] : null
  const isLatest = safeIndex === turns.length - 1

  if (!current || !selected) {
    return (
      <Sheet title={t('Context window')} onClose={onClose}>
        <div className="ui-sheet-content context-sheet">
          <div className="context-hero">
            <div className="context-hero-top">
              <div className="context-model">
                {report.model.provider && <ModelIcon provider={report.model.provider} model={report.model.id} size={18} />}
                <strong>{report.model.name}</strong>
              </div>
            </div>
            <Empty icon="context" text={t('Context growth will appear here after the first reply')} />
          </div>
        </div>
      </Sheet>
    )
  }

  const tone = contextTone(current.percent)
  const remaining = Math.max(0, current.limit - current.used)
  const canZoom = totals.maxUsed > 0 && totals.maxUsed < report.limit * 0.72
  const activeScale = canZoom ? scale : 'limit'
  const totalCache = cacheRatio(totals.spent)

  const heroSegments = ORDER
    .map((key) => ({ key, value: current.breakdown[key] }))
    .filter(({ value }) => value > 0)
  const heroDivisor = Math.max(current.limit, current.used, 1)

  const breakdownItems = ORDER
    .map((key) => ({ key, value: selected.breakdown[key] }))
    .filter(({ key, value }) => value > 0 || (key === 'summary' && selected.compacted > 0))
  const breakdownTotal = Math.max(selected.used, 1)

  const spentShown = selected.spent ?? totals.spent
  const spentIsChatTotal = !selected.spent && Boolean(totals.spent)
  const spentRatio = cacheRatio(spentShown)

  return (
    <Sheet title={t('Context window')} onClose={onClose}>
      <div className="ui-sheet-content context-sheet">
        <section className="context-hero">
          <div className="context-hero-top">
            <div className="context-model">
              {current.provider && <ModelIcon provider={current.provider} model={current.model} size={18} />}
              <strong>{current.modelName}</strong>
              {(report.allEstimated || current.estimated) && (
                <span className="context-badge" data-kind="estimate">{t('Estimated')}</span>
              )}
              {totals.compactions > 0 && (
                <span className="context-badge" data-kind="compact">{t('Compacted')}</span>
              )}
            </div>
            <strong className="context-percent" data-tone={tone}>
              {current.estimated ? `~${current.percent}%` : `${current.percent}%`}
            </strong>
          </div>

          <div className="context-hero-numbers">
            <span>
              {t('{used} of {limit} tokens', {
                used: formatTokens(current.used, loc),
                limit: formatTokens(current.limit, loc),
              })}
              {' · '}
              <small>{t('{left} left', { left: formatTokens(remaining, loc) })}</small>
            </span>
            {turns.length > 1 && (
              <span className="context-delta" data-tone={deltaTone(current)}>
                {t('{delta} last turn', { delta: formatDelta(current.delta, loc) })}
              </span>
            )}
          </div>

          <div
            className="context-bar"
            role="meter"
            aria-label={t('Context window usage')}
            aria-valuemin={0}
            aria-valuemax={current.limit}
            aria-valuenow={Math.min(current.used, current.limit)}
          >
            {heroSegments.map(({ key, value }) => (
              <i
                key={key}
                data-category={key}
                style={{ width: `${Math.min(100, (value / heroDivisor) * 100)}%` }}
                title={`${categoryTitle(key)}: ${formatTokens(value, loc)}`}
              />
            ))}
          </div>

          {report.modelMismatch && (
            <p className="context-mismatch">
              <Icon name="info" size={14} />
              <span>
                {t('Last data is from {from}; current model is {to}', {
                  from: report.modelMismatch.name,
                  to: report.model.name,
                })}
              </span>
            </p>
          )}

          <div className="context-stats">
            <div>
              <small>{t('Turns')}</small>
              <strong>{totals.turns.toLocaleString(loc)}</strong>
            </div>
            <div>
              <small>{t('Avg / turn')}</small>
              <strong>{turns.length > 1 ? formatDelta(totals.avgGrowth, loc) : formatTokens(current.used, loc)}</strong>
            </div>
            <div>
              <small>{t('Peak')}</small>
              <strong>{formatTokens(totals.maxUsed, loc)}</strong>
            </div>
            {totals.compactions > 0 ? (
              <div>
                <small>{t('Compactions')}</small>
                <strong>{totals.compactions.toLocaleString(loc)}</strong>
              </div>
            ) : totalCache !== null ? (
              <div>
                <small>{t('Cache read')}</small>
                <strong>{totalCache}%</strong>
              </div>
            ) : null}
          </div>
        </section>

        <section className="context-card">
          <div className="context-section-head">
            <h3>{t('Context growth')}</h3>
            {canZoom && (
              <div className="context-scale" role="group" aria-label={t('Chart scale')}>
                <Press pressed={activeScale === 'limit'} onPress={() => setScale('limit')}>
                  {t('To limit')}
                </Press>
                <Press pressed={activeScale === 'fit'} onPress={() => setScale('fit')}>
                  {t('Fit data')}
                </Press>
              </div>
            )}
          </div>

          <GrowthChart
            turns={turns}
            limit={report.limit}
            scale={activeScale}
            selectedIndex={safeIndex}
            gradientId={gradientId}
            loc={loc}
            onSelect={setSelectedIndex}
          />

          <div className="context-callout">
            <div className="context-callout-main">
              <strong>{t('Turn {n}', { n: selected.index })}</strong>
              {selected.prompt && <span title={selected.prompt}>{selected.prompt}</span>}
            </div>
            <div className="context-callout-meta">
              <strong>{selected.estimated ? `~${formatTokens(selected.used, loc)}` : formatTokens(selected.used, loc)}</strong>
              <small>({selected.percent}%)</small>
              <span className="context-delta" data-tone={deltaTone(selected)}>
                {formatDelta(selected.delta, loc)}
              </span>
              {selected.compactionKind === 'summary' && (
                <span className="context-pill" data-kind="compact">
                  {selected.compacted > 0
                    ? t('Compacted {count}', { count: selected.compacted })
                    : t('Compacted')}
                </span>
              )}
              {selected.compactionKind === 'drop' && (
                <span className="context-pill" data-kind="compact">{t('Context reduced')}</span>
              )}
              {selected.modelChanged && (
                <span className="context-pill">{selected.modelName}</span>
              )}
              {selected.estimated && (
                <span className="context-pill" data-kind="estimate">{t('Estimated')}</span>
              )}
            </div>
          </div>
        </section>

        <section className="context-card">
          <div className="context-section-head">
            <h3>{t('What uses space')}</h3>
            <div className="context-section-meta">
              <small>
                {isLatest ? t('Turn {n} · latest', { n: selected.index }) : t('Turn {n}', { n: selected.index })}
              </small>
              {!isLatest && (
                <Button kind="link" label={t('Latest')} onPress={() => setSelectedIndex(turns.length - 1)} />
              )}
            </div>
          </div>

          <div className="context-stack" aria-hidden="true">
            {breakdownItems.filter(({ value }) => value > 0).map(({ key, value }) => (
              <i
                key={key}
                data-category={key}
                style={{ width: `${Math.max(2, (value / breakdownTotal) * 100)}%` }}
              />
            ))}
          </div>

          <ul className="context-breakdown">
            {breakdownItems.map(({ key, value }) => {
              const share = Math.round((value / breakdownTotal) * 100)
              return (
                <li key={key}>
                  <i className="context-swatch" data-category={key} aria-hidden="true" />
                  <div className="context-breakdown-name">
                    <span>{categoryTitle(key)}</span>
                    <small>{categoryDetail(key, selected)}</small>
                  </div>
                  <div className="context-breakdown-value">
                    <strong>{formatTokens(value, loc)}</strong>
                    <small>{share}%</small>
                  </div>
                </li>
              )
            })}
          </ul>

          <p className="context-note">
            {selected.estimated
              ? t('Estimated from chat content because this model did not report exact context usage.')
              : t('Total comes from the model; category split is estimated from messages, attachments, and tools.')}
          </p>
        </section>

        {spentShown && (
          <section className="context-card">
            <div className="context-section-head">
              <h3>{spentIsChatTotal ? t('Model usage · whole chat') : t('Model usage · turn {n}', { n: selected.index })}</h3>
            </div>
            <div className="context-spent">
              <div>
                <small>{t('New input')}</small>
                <strong>{formatTokens(spentShown.input + spentShown.saved, loc)}</strong>
              </div>
              <div>
                <small>{t('Cache read')}</small>
                <strong>
                  {formatTokens(spentShown.reused, loc)}
                  {spentRatio !== null && <small> ({spentRatio}%)</small>}
                </strong>
              </div>
              <div>
                <small>{t('Output')}</small>
                <strong>{formatTokens(spentShown.output, loc)}</strong>
              </div>
              <div>
                <small>{t('Model calls')}</small>
                <strong>{spentShown.calls.toLocaleString(loc)}</strong>
              </div>
            </div>
            {!spentIsChatTotal && totals.spent && turns.length > 1 && (
              <p className="context-note">
                {t('Whole chat: {input} new, {reused} cached, {output} output across {calls} calls', {
                  input: formatTokens(totals.spent.input + totals.spent.saved, loc),
                  reused: formatTokens(totals.spent.reused, loc),
                  output: formatTokens(totals.spent.output, loc),
                  calls: totals.spent.calls.toLocaleString(loc),
                })}
              </p>
            )}
          </section>
        )}

        <section className="context-card">
          <div className="context-section-head">
            <h3>{t('By turn')}</h3>
            <small>{t('{count} turns', { count: turns.length })}</small>
          </div>
          <ul className="context-turns">
            {turns.map((turn, idx) => {
              const active = idx === safeIndex
              return (
                <li key={turn.messageId}>
                  <Press
                    className="context-turn"
                    pressed={active}
                    onPress={() => setSelectedIndex(idx)}
                  >
                    <span className="context-turn-num">#{turn.index}</span>
                    <div className="context-turn-body">
                      <span className="context-turn-prompt">
                        {turn.prompt || t('Turn {n}', { n: turn.index })}
                      </span>
                      <div className="context-turn-tags">
                        {turn.compactionKind && (
                          <span className="context-pill" data-kind="compact">{t('Compacted')}</span>
                        )}
                        {turn.counts.turnPdfs > 0 && (
                          <span className="context-pill">{t('{count} PDF', { count: turn.counts.turnPdfs })}</span>
                        )}
                        {turn.counts.turnImages > 0 && (
                          <span className="context-pill">{t('{count} img', { count: turn.counts.turnImages })}</span>
                        )}
                        {turn.counts.turnAttachments - turn.counts.turnPdfs - turn.counts.turnImages > 0 && (
                          <span className="context-pill">
                            {t('{count} files', { count: turn.counts.turnAttachments - turn.counts.turnPdfs - turn.counts.turnImages })}
                          </span>
                        )}
                        {turn.counts.deeds > 0 && (
                          <span className="context-pill">{t('{count} tools', { count: turn.counts.deeds })}</span>
                        )}
                        {turn.estimated && (
                          <span className="context-pill" data-kind="estimate">{t('Est.')}</span>
                        )}
                      </div>
                    </div>
                    <div className="context-turn-metrics">
                      <span className="context-delta" data-tone={deltaTone(turn)}>
                        {formatDelta(turn.delta, loc)}
                      </span>
                      <strong>{turn.estimated ? `~${formatTokens(turn.used, loc)}` : formatTokens(turn.used, loc)}</strong>
                      <div className="context-turn-bar" aria-hidden="true">
                        <i data-tone={contextTone(turn.percent)} style={{ width: `${Math.min(100, turn.percent)}%` }} />
                      </div>
                    </div>
                  </Press>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </Sheet>
  )
}

type ChartProps = {
  turns: ContextTurn[]
  limit: number
  scale: 'limit' | 'fit'
  selectedIndex: number
  gradientId: string
  loc: string
  onSelect(index: number): void
}

function GrowthChart({ turns, limit, scale, selectedIndex, gradientId, loc, onSelect }: ChartProps) {
  const plotW = CHART.right - CHART.left
  const plotH = CHART.bottom - CHART.top
  const maxUsed = Math.max(...turns.map((turn) => turn.used), 1)
  const yMax = scale === 'fit' ? Math.max(1000, Math.ceil((maxUsed * 1.18) / 1000) * 1000) : Math.max(limit, maxUsed)

  const yOf = (value: number) => CHART.bottom - (Math.max(0, value) / yMax) * plotH
  const xOf = (idx: number) => {
    if (turns.length === 1) return CHART.right
    return CHART.left + (idx / (turns.length - 1)) * plotW
  }

  const points = turns.map((turn, idx) => ({
    x: xOf(idx),
    y: yOf(turn.used),
    turn,
    idx,
  }))

  const curvePoints = turns.length === 1 ? [{ x: CHART.left, y: CHART.bottom }, points[0]] : points
  const areaPath = [
    `M ${curvePoints[0].x} ${CHART.bottom}`,
    ...curvePoints.map((pt) => `L ${pt.x} ${pt.y}`),
    `L ${curvePoints.at(-1)!.x} ${CHART.bottom}`,
    'Z',
  ].join(' ')

  const ticks = [0, yMax / 2, yMax]
  const step = Math.max(1, Math.ceil(turns.length / 6))
  const labelIndices = new Set<number>([0, turns.length - 1])
  for (let i = 0; i < turns.length; i += step) labelIndices.add(i)
  const selectedPt = points[selectedIndex]

  return (
    <div className="context-chart">
      <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={t('Context growth across turns')}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--meter)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--meter)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((tick, idx) => {
          const y = yOf(tick)
          return (
            <g key={idx}>
              <line className="context-grid" x1={CHART.left} y1={y} x2={CHART.right} y2={y} />
              <text className="context-axis" x={CHART.left - 8} y={y + 4} textAnchor="end">
                {tick === 0 ? '0' : formatTokens(tick, loc)}
              </text>
            </g>
          )
        })}

        {scale === 'limit' && limit <= yMax && (
          <g>
            <line className="context-limit-line" x1={CHART.left} y1={yOf(limit)} x2={CHART.right} y2={yOf(limit)} />
            <text className="context-limit-label" x={CHART.right} y={Math.max(12, yOf(limit) - 5)} textAnchor="end">
              {t('Limit {limit}', { limit: formatTokens(limit, loc) })}
            </text>
          </g>
        )}

        <path d={areaPath} fill={`url(#${gradientId})`} />

        {points.filter(({ turn }) => turn.compactionKind !== null).map(({ x, idx }) => (
          <g key={`c-${idx}`}>
            <line className="context-compact-line" x1={x} y1={CHART.top} x2={x} y2={CHART.bottom} />
            <polygon
              className="context-compact-mark"
              points={`${x},${CHART.top - 4} ${x + 4},${CHART.top} ${x},${CHART.top + 4} ${x - 4},${CHART.top}`}
            />
          </g>
        ))}

        {selectedPt && (
          <line
            className="context-guide"
            x1={selectedPt.x}
            y1={CHART.top}
            x2={selectedPt.x}
            y2={CHART.bottom}
          />
        )}

        {curvePoints.slice(1).map((pt, i) => {
          const from = curvePoints[i]
          const estimated = turns.length === 1 ? turns[0].estimated : (turns[i].estimated || turns[i + 1].estimated)
          return (
            <line
              key={i}
              className="context-line"
              data-estimated={estimated || undefined}
              x1={from.x}
              y1={from.y}
              x2={pt.x}
              y2={pt.y}
            />
          )
        })}

        {points.map(({ x, y, turn, idx }) => {
          const active = idx === selectedIndex
          const tone = turn.compactionKind ? 'compact' : contextTone(turn.percent)
          return (
            <g
              key={turn.messageId}
              className="context-point"
              data-active={active || undefined}
              data-estimated={turn.estimated || undefined}
              data-tone={tone}
              onClick={() => onSelect(idx)}
              onMouseEnter={() => onSelect(idx)}
            >
              <circle className="context-hit" cx={x} cy={y} r={14} />
              {active && <circle className="context-halo" cx={x} cy={y} r={8} />}
              <circle className="context-dot" cx={x} cy={y} r={active ? 4.5 : 3.5} />
            </g>
          )
        })}

        {turns.length === 1 && (
          <text className="context-axis" x={CHART.left} y={CHART.bottom + 18} textAnchor="middle">
            0
          </text>
        )}
        {points.map(({ x, turn, idx }) =>
          labelIndices.has(idx) ? (
            <text
              key={`x-${turn.messageId}`}
              className="context-axis"
              data-active={idx === selectedIndex || undefined}
              x={x}
              y={CHART.bottom + 18}
              textAnchor={idx === 0 && turns.length > 1 ? 'start' : idx === turns.length - 1 ? 'end' : 'middle'}
            >
              #{turn.index}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  )
}
