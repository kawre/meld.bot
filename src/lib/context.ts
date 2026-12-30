import { estimateAttachment, estimateDeeds, estimateText } from '../../core/context.js'
import type { Account } from './useAccounts'
import type { Assignment, ContextParts, Message, Spent, Status } from '../types'

export const DEFAULT_ESTIMATED_LIMIT = 200_000
const BASE_SYSTEM_TOKENS = 750
const DROP_RATIO = 0.8
const DROP_MIN_TOKENS = 5_000

export type ContextCategory = 'instructions' | 'summary' | 'history' | 'attachments' | 'tools'

export type ContextBreakdown = Record<ContextCategory, number>

export type ContextCounts = {
  messages: number
  attachments: number
  images: number
  pdfs: number
  turnAttachments: number
  turnImages: number
  turnPdfs: number
  deeds: number
}

export type ContextTurn = {
  index: number
  messageId: string
  prompt: string
  at?: number
  provider: string
  model: string
  modelName: string
  exact?: string
  used: number
  limit: number
  window?: number
  percent: number
  delta: number
  estimated: boolean
  breakdownEstimated: boolean
  compacted: number
  compactionKind: 'summary' | 'drop' | null
  modelChanged: boolean
  breakdown: ContextBreakdown
  counts: ContextCounts
  spent?: Spent
}

export type ContextTotals = {
  turns: number
  maxUsed: number
  avgGrowth: number
  compactions: number
  spent?: Spent
}

export type ContextReport = {
  model: { provider: string; id: string; name: string; exact?: string }
  current: ContextTurn | null
  limit: number
  hasMeasured: boolean
  allEstimated: boolean
  modelMismatch: { provider: string; model: string; name: string } | null
  turns: ContextTurn[]
  totals: ContextTotals
}

export type ContextInput = {
  messages?: Message[]
  job?: Assignment
  accounts?: Account[]
  status?: Status | null
}

export function withVersion(name: string, exact = '') {
  const [, major, minor] = /^claude-[a-z]+-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(exact) ?? []
  return major && !/\d/.test(name) ? `${name} ${minor ? `${major}.${minor}` : major}` : name
}

export function resolveModelName(providerId: string, modelId: string, accounts: Account[] = [], status?: Status | null, exact?: string) {
  const account = accounts.find(({ provider }) => provider.id === providerId)
  const models = account?.details?.fields.model
  const resolvedModel = modelId || models?.value || ''
  const optionName = models?.options.find(({ value }) => value === resolvedModel)?.name
  const providerLabel = account?.provider.label || status?.providers.find(({ id }) => id === providerId)?.label || providerId
  const base = optionName || resolvedModel || providerLabel
  return withVersion(base, exact)
}

export function contextTone(percent: number): 'normal' | 'warn' | 'high' {
  if (percent >= 90) return 'high'
  if (percent >= 75) return 'warn'
  return 'normal'
}

export function formatPercent(used: number, limit: number) {
  if (limit <= 0 || used <= 0) return 0
  return Math.min(999, Math.round((used / limit) * 100))
}

export function formatTokens(value: number, loc?: string) {
  const abs = Math.abs(value)
  const sign = value < 0 ? '−' : ''
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toLocaleString(loc, { maximumFractionDigits: 2 })}M`
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toLocaleString(loc, { maximumFractionDigits: abs >= 100_000 ? 0 : 1 })}k`
  }
  return `${sign}${Math.round(abs).toLocaleString(loc)}`
}

export function formatDelta(value: number, loc?: string) {
  if (value === 0) return '0'
  return value > 0 ? `+${formatTokens(value, loc)}` : formatTokens(value, loc)
}

export function cacheRatio(spent?: Spent) {
  if (!spent) return null
  const totalInput = spent.input + spent.saved + spent.reused
  if (totalInput <= 0) return null
  return Math.round((spent.reused / totalInput) * 100)
}

export function reconcileBreakdown(raw: ContextBreakdown, used: number, measured: boolean): ContextBreakdown {
  const clean: ContextBreakdown = {
    instructions: Math.max(0, Math.round(raw.instructions || 0)),
    summary: Math.max(0, Math.round(raw.summary || 0)),
    history: Math.max(0, Math.round(raw.history || 0)),
    attachments: Math.max(0, Math.round(raw.attachments || 0)),
    tools: Math.max(0, Math.round(raw.tools || 0)),
  }
  const sum = clean.instructions + clean.summary + clean.history + clean.attachments + clean.tools
  if (!measured) return clean
  if (used <= 0) return { instructions: 0, summary: 0, history: 0, attachments: 0, tools: 0 }
  if (sum === 0) return { instructions: 0, summary: 0, history: 0, attachments: 0, tools: used }
  if (sum <= used) {
    return { ...clean, tools: clean.tools + (used - sum) }
  }
  const keys: ContextCategory[] = ['instructions', 'summary', 'history', 'attachments', 'tools']
  const scaled: ContextBreakdown = { instructions: 0, summary: 0, history: 0, attachments: 0, tools: 0 }
  let total = 0
  let largest: ContextCategory = 'history'
  let largestValue = -1
  for (const key of keys) {
    scaled[key] = Math.round((clean[key] * used) / sum)
    total += scaled[key]
    if (scaled[key] > largestValue) {
      largestValue = scaled[key]
      largest = key
    }
  }
  const diff = used - total
  if (diff !== 0) scaled[largest] = Math.max(0, scaled[largest] + diff)
  return scaled
}

function estimateBaselineInstructions(job?: Assignment, status?: Status | null) {
  let tokens = BASE_SYSTEM_TOKENS
  const shared = status?.shared
  if (shared?.notes) tokens += estimateText(shared.notes)
  if (job?.notes) tokens += estimateText(job.notes)
  const skills = [...(job?.skills ?? []), ...(shared?.skills ?? [])]
  for (const skill of skills) {
    tokens += estimateText(skill.name) + estimateText(skill.about) + 8
  }
  return tokens
}

function previewOf(users: Message[]) {
  const text = users.map((message) => message.text.trim()).filter(Boolean).join(' ')
  if (text) {
    const line = text.replace(/\s+/g, ' ').trim()
    return line.length > 84 ? `${line.slice(0, 83)}…` : line
  }
  const files = users.flatMap((message) => message.files ?? []).map((file) => file.name).filter(Boolean)
  if (files.length === 0) return ''
  const joined = files.join(', ')
  return joined.length > 84 ? `${joined.slice(0, 83)}…` : joined
}

function sumSpent(list: Spent[]): Spent | undefined {
  if (list.length === 0) return undefined
  return list.reduce<Spent>(
    (all, item) => ({
      calls: all.calls + item.calls,
      input: all.input + item.input,
      saved: all.saved + item.saved,
      reused: all.reused + item.reused,
      output: all.output + item.output,
    }),
    { calls: 0, input: 0, saved: 0, reused: 0, output: 0 },
  )
}

function partsToBreakdown(parts: ContextParts): ContextBreakdown {
  return {
    instructions: Math.max(0, Math.round(parts.instructions || 0)),
    summary: Math.max(0, Math.round(parts.summary || 0)),
    history: Math.max(0, Math.round(parts.history || 0)),
    attachments: Math.max(0, Math.round(parts.attachments || 0)),
    tools: Math.max(0, Math.round(parts.tools || 0)),
  }
}

function partialReplies(messages: Message[]) {
  const partial = new Set<Message>()
  let measured = false
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]
    if (message.role === 'user') measured = false
    else if (message.context) measured = true
    else if (measured || message.files?.length || message.choice) partial.add(message)
  }
  return partial
}

export function analyzeContext({ messages = [], job, accounts = [], status }: ContextInput): ContextReport {
  const provider = job?.provider ?? ''
  const account = accounts.find((item) => item.provider.id === provider)
  const defaultModel = job?.model || account?.details?.fields.model?.value || ''
  const baselineInstructions = estimateBaselineInstructions(job, status)

  const measuredLimits = messages.map((message) => message.context?.limit).filter((value): value is number => Boolean(value && value > 0))
  const fallbackLimit = measuredLimits.at(-1) ?? DEFAULT_ESTIMATED_LIMIT

  const turns: ContextTurn[] = []
  let cumulativeHistory = 0
  let cumulativeAttachments = 0
  let cumulativeMessages = 0
  let cumulativeAttachmentCount = 0
  let cumulativeImages = 0
  let cumulativePdfs = 0

  let pendingUsers: Message[] = []
  let turnAttachments = 0
  let turnImages = 0
  let turnPdfs = 0
  let turnDeedsTokens = 0
  let turnDeedsCount = 0
  let turnAssistantTokens = 0
  let lastCompacted = 0

  const partial = partialReplies(messages)

  for (const message of messages) {
    if (message.error) continue

    if (message.role === 'user') {
      pendingUsers.push(message)
      cumulativeMessages += 1
      cumulativeHistory += estimateText(message.text) + estimateText(message.note)
      for (const file of message.files ?? []) {
        cumulativeAttachments += estimateAttachment(file)
        cumulativeAttachmentCount += 1
        turnAttachments += 1
        if (file.kind === 'image') {
          cumulativeImages += 1
          turnImages += 1
        }
        if (file.kind === 'pdf') {
          cumulativePdfs += 1
          turnPdfs += 1
        }
      }
      continue
    }

    if (message.deeds?.length) {
      turnDeedsCount += message.deeds.length
      turnDeedsTokens += estimateDeeds(message.deeds)
      continue
    }

    if (message.team?.length) {
      turnDeedsCount += message.team.length
      for (const member of message.team) {
        turnDeedsTokens += estimateText(member.task) + estimateText(member.text)
      }
      continue
    }

    if (message.step || partial.has(message)) {
      turnAssistantTokens += estimateText(message.text)
      continue
    }

    const replyTokens = estimateText(message.text) + estimateText(message.note)
    cumulativeMessages += 1
    cumulativeHistory += replyTokens + turnAssistantTokens
    turnAssistantTokens = 0

    const ctx = message.context
    const measured = Boolean(ctx && Number.isFinite(ctx.used) && ctx.used >= 0 && Number.isFinite(ctx.limit) && ctx.limit > 0)
    const turnProvider = ctx?.provider || provider
    const turnModel = ctx?.model ?? job?.model ?? defaultModel
    const exact = ctx?.exact

    const raw: ContextBreakdown = ctx?.parts
      ? partsToBreakdown(ctx.parts)
      : {
          instructions: baselineInstructions,
          summary: 0,
          history: cumulativeHistory,
          attachments: cumulativeAttachments,
          tools: turnDeedsTokens,
        }

    const rawTotal = raw.instructions + raw.summary + raw.history + raw.attachments + raw.tools
    const used = measured ? ctx!.used : rawTotal
    const limit = measured ? ctx!.limit : fallbackLimit
    const breakdown = reconcileBreakdown(raw, used, measured)

    const previous = turns.at(-1)
    const modelChanged = Boolean(previous && (turnProvider !== previous.provider || turnModel !== previous.model))
    const delta = previous ? used - previous.used : used
    const compacted = ctx?.compacted && ctx.compacted > 0 ? ctx.compacted : 0
    const summarized = Boolean(previous) && compacted > lastCompacted
    if (compacted > lastCompacted) lastCompacted = compacted
    const dropped = Boolean(previous && !modelChanged && previous.used > 0 && used < previous.used * DROP_RATIO && previous.used - used >= DROP_MIN_TOKENS)
    const compactionKind: ContextTurn['compactionKind'] = summarized ? 'summary' : dropped ? 'drop' : null

    turns.push({
      index: turns.length + 1,
      messageId: message.id,
      prompt: previewOf(pendingUsers),
      at: message.at ?? pendingUsers.at(-1)?.at,
      provider: turnProvider,
      model: turnModel,
      modelName: resolveModelName(turnProvider, turnModel, accounts, status, exact),
      exact,
      used,
      limit,
      window: measured ? ctx!.window : undefined,
      percent: formatPercent(used, limit),
      delta,
      estimated: !measured,
      breakdownEstimated: true,
      compacted,
      compactionKind,
      modelChanged,
      breakdown,
      counts: {
        messages: cumulativeMessages,
        attachments: cumulativeAttachmentCount,
        images: cumulativeImages,
        pdfs: cumulativePdfs,
        turnAttachments,
        turnImages,
        turnPdfs,
        deeds: turnDeedsCount,
      },
      spent: message.spent,
    })

    pendingUsers = []
    turnAttachments = 0
    turnImages = 0
    turnPdfs = 0
    turnDeedsTokens = 0
    turnDeedsCount = 0
  }

  const current = turns.at(-1) ?? null
  const hasMeasured = turns.some((turn) => !turn.estimated)
  const allEstimated = turns.length > 0 && !hasMeasured
  const modelName = resolveModelName(provider, defaultModel, accounts, status, current && current.provider === provider && current.model === (job?.model ?? '') ? current.exact : undefined)

  const modelMismatch =
    current && !current.estimated && provider && (current.provider !== provider || current.model !== (job?.model ?? ''))
      ? { provider: current.provider, model: current.model, name: current.modelName }
      : null

  const growthSteps = turns.slice(1).filter((turn) => !turn.compactionKind && !turn.modelChanged).map((turn) => turn.delta)
  const avgGrowth =
    turns.length === 0
      ? 0
      : growthSteps.length > 0
        ? Math.round(growthSteps.reduce((sum, value) => sum + value, 0) / growthSteps.length)
        : turns[0].used

  const spentList = turns.map((turn) => turn.spent).filter((item): item is Spent => Boolean(item))

  return {
    model: {
      provider,
      id: defaultModel,
      name: modelName,
      exact: current && !modelMismatch ? current.exact : undefined,
    },
    current,
    limit: current?.limit ?? fallbackLimit,
    hasMeasured,
    allEstimated,
    modelMismatch,
    turns,
    totals: {
      turns: turns.length,
      maxUsed: turns.reduce((max, turn) => Math.max(max, turn.used), 0),
      avgGrowth,
      compactions: turns.filter((turn) => turn.compactionKind === 'summary').length,
      spent: sumSpent(spentList),
    },
  }
}
