import assert from 'node:assert/strict'
import { test } from 'node:test'
import { estimateAttachment, estimateDeeds, estimateText, IMAGE_TOKENS, measurePrompt, PDF_PAGE_TOKENS } from '../core/context.js'
import { createChat } from '../core/chat.js'
import { createRecall } from '../core/recall.js'
import { startRun } from '../core/run.js'
import { analyzeContext, cacheRatio, contextTone, DEFAULT_ESTIMATED_LIMIT, formatDelta, formatPercent, formatTokens, reconcileBreakdown, resolveModelName, withVersion } from '../src/lib/context.ts'

test('core context estimation measures text, attachments, deeds, and prompt sections', () => {
  assert.equal(estimateText(''), 0)
  assert.equal(estimateText(null), 0)
  assert.equal(estimateText('12345678'), 2)

  assert.equal(estimateAttachment(null), 0)
  assert.equal(estimateAttachment({ kind: 'image', data: 'data:image/png;base64,AAA' }), IMAGE_TOKENS)
  assert.equal(estimateAttachment({ kind: 'pdf', pages: 3, data: 'id' }), 3 * PDF_PAGE_TOKENS)
  assert.equal(estimateAttachment({ kind: 'pdf', pages: 2, parts: [{ text: 'abcd' }, { image: 'data:image/png;base64,AA' }] }), 1 + IMAGE_TOKENS)
  assert.equal(estimateAttachment({ kind: 'shown', name: 'chart.png' }), estimateText('chart.png'))
  assert.equal(estimateAttachment({ kind: 'text', data: 'hello world!' }), 3)

  assert.equal(estimateDeeds([]), 0)
  assert.equal(estimateDeeds([null, { detail: 'ls', input: 'ls -la', result: 'file1\nfile2' }]), estimateText('ls') + estimateText('ls -la') + estimateText('file1\nfile2'))

  const measured = measurePrompt({
    instructions: 'Be helpful.',
    older: true,
    messages: [
      { role: 'assistant', text: 'Summary of older turns' },
      { role: 'user', text: 'Check this file', note: 'extra', files: [{ kind: 'text', data: '12345678' }] },
      { role: 'assistant', text: 'Looks good' },
    ],
    deeds: [{ detail: 'run', input: 'test', result: 'ok' }],
  })
  assert.ok(measured.instructions > 0)
  assert.ok(measured.summary > 0)
  assert.ok(measured.history > 0)
  assert.equal(measured.attachments, 2)
  assert.ok(measured.tools > 0)

  const withoutSummary = measurePrompt({ instructions: 'Hi', messages: [{ role: 'user', text: 'Hello' }] })
  assert.equal(withoutSummary.summary, undefined)
})

test('run records prompt parts, turn deeds, and compaction count on message context', async () => {
  const provider = {
    id: 'claude',
    label: 'Claude',
    fields: [{ name: 'model', label: 'Model', type: 'select', default: 'sonnet' }],
    async reply({ onContext, onAction }) {
      onAction?.({ id: 't1', kind: 'command', detail: 'npm test', state: 'working', input: 'npm test' })
      onAction?.({ id: 't1', kind: 'command', detail: 'npm test', state: 'done', result: 'all 42 tests passed' })
      onContext?.(24000, 200000, 'claude-sonnet-4-6')
      return (async function* () {
        yield 'Done.'
      })()
    },
  }
  const chat = createChat({ providers: [provider], settings: { load: () => ({ values: { claude: { model: 'sonnet' } } }) } })
  const run = startRun({
    chat,
    id: 'c1',
    agent: 'meldbot',
    history: [
      { id: 'u1', role: 'user', text: 'Old question' },
      { id: 'a1', role: 'assistant', text: 'Old answer' },
      { id: 'u2', role: 'user', text: 'Run tests', files: [{ name: 'notes.txt', kind: 'text', data: 'a'.repeat(400) }] },
    ],
    view: (messages) => ({ opening: 'Earlier summary of old turns', messages: messages.slice(-1), compacted: 2 }),
    think: false,
    newId: () => 'n1',
    now: () => 1000,
    onChange() {},
    onTitle() {},
    onNext() {},
  })
  const { messages } = await run.done
  const reply = messages.findLast((message) => message.role === 'assistant' && !message.deeds)
  assert.equal(reply.context.used, 24000)
  assert.equal(reply.context.limit, 200000)
  assert.equal(reply.context.compacted, 2)
  assert.ok(reply.context.parts.instructions > 0)
  assert.ok(reply.context.parts.summary > 0)
  assert.ok(reply.context.parts.history > 0)
  assert.equal(reply.context.parts.attachments, 100)
  assert.ok(reply.context.parts.tools > 0)
})

test('recall.view reports how many older messages were compacted', () => {
  const store = { readRecap: () => ({ upto: 'm2', text: '- key fact' }), writeRecap() {} }
  const recall = createRecall({ store, chat: () => null, read: () => null })
  const history = [
    { id: 'm1', role: 'user', text: 'First question' },
    { id: 'm2', role: 'assistant', text: 'First answer' },
    { id: 'm3', role: 'user', text: 'Second question' },
  ]
  const viewed = recall.view('c1', history)
  assert.equal(viewed.compacted, 2)
  assert.equal(viewed.messages.length, 1)
  assert.match(viewed.opening, /key fact/)
})

test('formatting and reconciliation helpers handle edge cases cleanly', () => {
  assert.equal(withVersion('Claude Sonnet', 'claude-sonnet-4-6'), 'Claude Sonnet 4.6')
  assert.equal(withVersion('Claude Sonnet 4', 'claude-sonnet-4-6'), 'Claude Sonnet 4')
  assert.equal(contextTone(40), 'normal')
  assert.equal(contextTone(75), 'warn')
  assert.equal(contextTone(90), 'high')
  assert.equal(formatPercent(0, 200000), 0)
  assert.equal(formatPercent(50000, 200000), 25)
  assert.equal(formatTokens(950, 'en-US'), '950')
  assert.equal(formatTokens(12400, 'en-US'), '12.4k')
  assert.equal(formatTokens(150000, 'en-US'), '150k')
  assert.equal(formatTokens(1250000, 'en-US'), '1.25M')
  assert.equal(formatDelta(0, 'en-US'), '0')
  assert.equal(formatDelta(4200, 'en-US'), '+4.2k')
  assert.equal(formatDelta(-12000, 'en-US'), '−12k')
  assert.equal(cacheRatio(undefined), null)
  assert.equal(cacheRatio({ calls: 1, input: 0, saved: 0, reused: 0, output: 10 }), null)
  assert.equal(cacheRatio({ calls: 2, input: 1000, saved: 1000, reused: 8000, output: 500 }), 80)

  const under = reconcileBreakdown({ instructions: 1000, summary: 0, history: 2000, attachments: 500, tools: 500 }, 10000, true)
  assert.equal(under.tools, 6500)
  assert.equal(under.instructions + under.summary + under.history + under.attachments + under.tools, 10000)

  const over = reconcileBreakdown({ instructions: 4000, summary: 1000, history: 10000, attachments: 5000, tools: 0 }, 10000, true)
  assert.equal(over.instructions + over.summary + over.history + over.attachments + over.tools, 10000)
  assert.ok(over.history > over.instructions)

  assert.deepEqual(reconcileBreakdown({ instructions: 10, summary: 0, history: 0, attachments: 0, tools: 0 }, 0, true), {
    instructions: 0, summary: 0, history: 0, attachments: 0, tools: 0,
  })
  assert.deepEqual(reconcileBreakdown({ instructions: 0, summary: 0, history: 0, attachments: 0, tools: 0 }, 500, true), {
    instructions: 0, summary: 0, history: 0, attachments: 0, tools: 500,
  })
})

test('analyzeContext tracks multi-turn growth, compaction, spent totals, and model changes', () => {
  const accounts = [
    {
      provider: { id: 'claude', label: 'Claude', dynamic: true, fields: [] },
      details: { fields: { model: { value: 'sonnet', options: [{ value: 'sonnet', name: 'Claude Sonnet' }, { value: 'opus', name: 'Claude Opus' }] } } },
    },
  ]
  const messages = [
    { id: 'u1', role: 'user', text: 'Summarize the architecture', at: 1000 },
    {
      id: 'a1', role: 'assistant', text: 'Here is an overview.', at: 2000,
      context: { provider: 'claude', model: 'sonnet', used: 22000, limit: 200000, exact: 'claude-sonnet-4-6', parts: { instructions: 2000, history: 1500, attachments: 0, tools: 500 } },
      spent: { calls: 1, input: 1000, saved: 18000, reused: 2000, output: 1000 },
    },
    { id: 'u2', role: 'user', text: 'Check this PDF report', at: 3000, files: [{ name: 'q3.pdf', kind: 'pdf', data: 'p1', pages: 12 }] },
    { id: 'd2', role: 'assistant', text: '', deeds: [{ id: 'k1', agent: 'meldbot', kind: 'search', detail: 'revenue', state: 'done', at: 3100, input: 'revenue', result: 'found 3 tables' }] },
    { id: 's2', role: 'assistant', text: 'Looking into tables…', step: true, at: 3200 },
    {
      id: 'a2', role: 'assistant', text: 'Revenue grew 18%.', at: 4000,
      context: { provider: 'claude', model: 'sonnet', used: 68000, limit: 200000, exact: 'claude-sonnet-4-6', parts: { instructions: 2000, history: 3200, attachments: 18000, tools: 4800 } },
      spent: { calls: 3, input: 500, saved: 42000, reused: 20000, output: 1800 },
    },
    { id: 'u3', role: 'user', text: 'Continue with Q4 plan', at: 5000 },
    {
      id: 'a3', role: 'assistant', text: 'Drafted Q4 roadmap.', at: 6000,
      context: { provider: 'claude', model: 'sonnet', used: 34000, limit: 200000, exact: 'claude-sonnet-4-6', compacted: 4, parts: { instructions: 2000, summary: 1800, history: 2600, attachments: 0, tools: 1200 } },
      spent: { calls: 1, input: 400, saved: 8000, reused: 24000, output: 1200 },
    },
    { id: 'u4', role: 'user', text: 'Refine milestones', at: 7000 },
    {
      id: 'a4', role: 'assistant', text: 'Milestones updated.', at: 8000,
      context: { provider: 'claude', model: 'sonnet', used: 42000, limit: 200000, exact: 'claude-sonnet-4-6', compacted: 4, parts: { instructions: 2000, summary: 1800, history: 4800, attachments: 0, tools: 1400 } },
      spent: { calls: 1, input: 300, saved: 6000, reused: 32000, output: 900 },
    },
  ]

  const report = analyzeContext({
    messages,
    job: { provider: 'claude', model: 'opus' },
    accounts,
  })

  assert.equal(report.turns.length, 4)
  assert.equal(report.hasMeasured, true)
  assert.equal(report.allEstimated, false)
  assert.equal(report.model.name, 'Claude Opus')
  assert.deepEqual(report.modelMismatch, { provider: 'claude', model: 'sonnet', name: 'Claude Sonnet 4.6' })
  assert.equal(report.turns[0].delta, 22000)
  assert.equal(report.turns[1].delta, 46000)
  assert.equal(report.turns[1].counts.pdfs, 1)
  assert.equal(report.turns[1].counts.turnPdfs, 1)
  assert.equal(report.turns[1].counts.deeds, 1)
  assert.equal(report.turns[2].delta, -34000)
  assert.equal(report.turns[2].counts.turnPdfs, 0)
  assert.equal(report.turns[2].compacted, 4)
  assert.equal(report.turns[2].compactionKind, 'summary')
  assert.equal(report.turns[2].breakdown.summary, 1800)
  assert.equal(report.turns[3].compactionKind, null)
  assert.equal(report.turns[3].breakdown.summary, 1800)
  assert.equal(report.totals.compactions, 1)
  assert.equal(report.totals.maxUsed, 68000)
  assert.equal(report.totals.avgGrowth, 27000)
  assert.equal(report.totals.spent.calls, 6)
})

test('analyzeContext falls back to clear estimation when provider context is missing and detects implicit drops', () => {
  const estimated = analyzeContext({
    messages: [
      { id: 'u1', role: 'user', text: 'Hello there', files: [{ name: 'pic.png', kind: 'image', data: 'data:image/png;base64,AAA' }] },
      { id: 'a1', role: 'assistant', text: 'Nice picture!' },
      { id: 'e1', role: 'assistant', text: '', error: 'temporary network error' },
    ],
    job: { provider: 'chatgpt', model: 'gpt-5', notes: 'Be brief.' },
    status: {
      ready: true, editable: true, locked: false, protected: false, safe: true, rev: 1, agents: {}, provider: 'chatgpt',
      shared: { notes: 'Always answer in Polish.', skills: [{ id: 's1', name: 'Docs', about: 'Write docs', text: 'Long skill' }], rev: 1 },
      providers: [{ id: 'chatgpt', label: 'ChatGPT', dynamic: false, fields: [] }],
    },
  })
  assert.equal(estimated.turns.length, 1)
  assert.equal(estimated.allEstimated, true)
  assert.equal(estimated.hasMeasured, false)
  assert.equal(estimated.limit, DEFAULT_ESTIMATED_LIMIT)
  assert.equal(estimated.turns[0].estimated, true)
  assert.equal(estimated.turns[0].breakdown.attachments, IMAGE_TOKENS)
  assert.ok(estimated.turns[0].breakdown.instructions > 750)
  assert.equal(resolveModelName('chatgpt', '', [], { providers: [{ id: 'chatgpt', label: 'ChatGPT', dynamic: false, fields: [] }] }), 'ChatGPT')

  const dropped = analyzeContext({
    messages: [
      { id: 'u1', role: 'user', text: 'Big task' },
      { id: 'a1', role: 'assistant', text: 'Done 1', context: { provider: 'chatgpt', model: 'gpt-5', used: 90000, limit: 200000 } },
      { id: 'u2', role: 'user', text: 'Next step' },
      { id: 'a2', role: 'assistant', text: 'Done 2', context: { provider: 'chatgpt', model: 'gpt-5', used: 40000, limit: 200000 } },
    ],
    job: { provider: 'chatgpt', model: 'gpt-5' },
  })
  assert.equal(dropped.turns[1].compactionKind, 'drop')
  assert.equal(dropped.totals.compactions, 0)
})

test('only new notes count as a compaction, not the tool results that leave after a reply', () => {
  const turn = (index, used, compacted) => [
    { id: `u${index}`, role: 'user', text: 'Go on' },
    { id: `a${index}`, role: 'assistant', text: 'Done', context: { provider: 'claude', model: 'opus', used, limit: 367000, window: 1000000, compacted, parts: { instructions: 6000, summary: 1500, history: 8000, attachments: 0, tools: 0 } } },
  ]
  const { turns, totals } = analyzeContext({
    messages: [...turn(1, 20000, 10), ...turn(2, 95000, 10), ...turn(3, 21000, 10), ...turn(4, 120000, 10), ...turn(5, 18000, 24)],
    job: { provider: 'claude', model: 'opus' },
  })
  assert.deepEqual(turns.map(({ compactionKind }) => compactionKind), [null, null, 'drop', null, 'summary'])
  assert.equal(totals.compactions, 1)
  assert.deepEqual([turns[1].percent, turns[1].window], [26, 1000000])
})

test('pictures and choices without a measurement of their own are not turns, so they show no false drop', () => {
  const context = (used) => ({ provider: 'antigravity', model: '', used, limit: 1048576 })
  const picture = (id, text) => ({ id, role: 'assistant', text, files: [{ name: 'a.png', kind: 'image', data: '' }] })
  const choice = { question: 'Which one?', kind: 'one', options: [{ label: 'A' }, { label: 'B' }] }
  const start = [{ id: 'u1', role: 'user', text: 'Hi' }, { id: 'a1', role: 'assistant', text: 'Hello', context: context(30000) }, { id: 'u2', role: 'user', text: 'Go on' }]
  const end = { id: 'a2', role: 'assistant', text: 'Here it is', context: context(31000) }
  for (const messages of [
    [...start, picture('p', 'Two screenshots'), end],
    [...start, picture('p', ''), end],
    [...start, end, picture('p', 'Shown later')],
    [...start, { id: 'c', role: 'assistant', text: 'Which one?', choice }, end],
    [...start, { id: 't', role: 'assistant', text: 'Pick one' }, { ...end, choice }],
  ]) {
    const { turns, totals, current } = analyzeContext({ messages, job: { provider: 'antigravity', model: '' } })
    assert.deepEqual(turns.map(({ used, estimated, compactionKind }) => [used, estimated, compactionKind]), [[30000, false, null], [31000, false, null]])
    assert.deepEqual([totals.compactions, current.messageId, turns[1].prompt], [0, 'a2', 'Go on'])
  }

  const unmeasured = analyzeContext({ messages: [...start, { id: 'a2', role: 'assistant', text: 'Without a measurement' }], job: { provider: 'antigravity', model: '' } })
  assert.deepEqual(unmeasured.turns.map(({ estimated }) => estimated), [false, true])
})
