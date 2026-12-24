import { router } from 'expo-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { boundsOf, drawn, into, linkCurve, outOf } from '../../src/lib/flow/geometry'
import { noHistory, record, redo, undo } from '../../src/lib/flow/history'
import { ScrollView, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { KINDS, LIMITS, SIZE, snap } from '../../core/flow'
import { radius } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { LEAD, useAgents } from '../../src/lib/agents'
import type { FlowLink, FlowRun, FlowStep, StepKind, Workflow } from '../../src/types'
import { useConversations } from './chats'
import { append, destinations, kinds, newId, states, toggleLink } from './flow'
import { Action, Group, Problem } from './Panel'
import { colors } from './theme'
import { Field } from './ui/Field'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { Round } from './ui/Round'
import { Row } from './ui/Row'

const branches = ['yes', 'no'] as const
const way = (when?: FlowLink['when']) => when ? t(when === 'yes' ? 'Yes' : 'No') : t('What comes next')

/** Keep the desktop coordinates. The list below also exposes overlapped nodes and branch destinations. */
export function Board({ flow, run, edit }: { flow: Workflow; run?: FlowRun; edit(id: string): void }) {
  const { steps, links } = flow
  const agents = useAgents()
  const { mirror, online } = useConversations()
  const [scale, zoom] = useState(1)
  const [error, report] = useState('')
  const { x, y, width, height } = boundsOf(steps)
  const nodes = steps.map(s => ({ ...s, x: s.x - x, y: s.y - y }))
  const byId = new Map(nodes.map(s => [s.id, s]))
  const history = useRef(noHistory)
  const previous = useRef(flow)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!busy && flow.rev > previous.current.rev) history.current = record(history.current, previous.current)
    previous.current = flow
  }, [flow, busy])
  async function travel(back: boolean) {
    const next = (back ? undo : redo)(history.current, flow)
    if (!next) return
    setBusy(true)
    try {
      await mirror.editWorkflow(flow.id, next.ops)
      history.current = next.history
      report('')
    } catch (e) {
      report((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Round icon="undo" label={t('Undo')} disabled={busy || !online} onPress={() => void travel(true)} />
      <Round icon="redo" label={t('Redo')} disabled={busy || !online} onPress={() => void travel(false)} />
      <Round icon="less" label={t('Zoom out')} disabled={scale <= 0.4} onPress={() => zoom(Math.max(0.4, scale - 0.2))} />
      <Round icon="fit" label={t('Actual size')} onPress={() => zoom(1)} />
      <Round icon="add" label={t('Zoom in')} disabled={scale >= 1.4} onPress={() => zoom(Math.min(1.4, scale + 0.2))} />
    </View>
    <Problem message={error} />
    {width * height < 6000000 && <ScrollView horizontal nestedScrollEnabled>
      <ScrollView nestedScrollEnabled style={{ maxHeight: 340 }}>
        <View style={{ width: width * scale, height: height * scale }}>
          <Svg width={width * scale} height={height * scale} viewBox={`0 0 ${width} ${height}`}>
            {links.map(({ from, to, when }, i) => {
              const curve = linkCurve(outOf(byId.get(from)!, when), into(byId.get(to)!))
              return <Path key={i} d={drawn(curve) + ' m-7 -4 l7 4 -7 4'}
                stroke={colors.muted} strokeWidth={2} strokeDasharray={when === 'no' ? '5 4' : undefined} fill="none" />
            })}
          </Svg>
          {nodes.map(s => <Movable key={s.id} step={s} scale={scale} edit={edit} move={(dx, dy) => {
            report('')
            void mirror.editWorkflow(flow.id, [{ op: 'move', id: s.id, x: snap(s.x + x + dx), y: snap(s.y + y + dy) }]).catch(e => report(e.message))
          }}>
            <Label kind="footnote" muted numberOfLines={1}>{[t(kinds[s.kind]), s.agent && agents[s.agent]?.name].filter(Boolean).join(' · ')}</Label>
            <Label kind="headline" numberOfLines={1}>{s.title}</Label>
            {run?.steps[s.id] && <Label kind="footnote" numberOfLines={1}>{t(states[run.steps[s.id].state])}</Label>}
          </Movable>)}
        </View>
      </ScrollView>
    </ScrollView>}
    <Group title={t('Steps')}>
      {nodes.sort((a, b) => a.x - b.x || a.y - b.y).map(s => {
        const next = links.filter(l => l.from === s.id).map(l => [l.when && way(l.when), byId.get(l.to)?.title].filter(Boolean).join(' → '))
        return <Row key={s.id} title={s.title} icon={s.kind === 'ask' ? 'question' : s.kind === 'end' ? 'end' : s.kind === 'script' ? 'command' : 'branch'}
          note={next.length ? t('Next: {names}', { names: next.join(', ') }) : t(kinds[s.kind])} onPress={() => edit(s.id)} />
      })}
    </Group>
  </>
}

function Movable({ step, scale, move, edit, children }: {
  step: FlowStep; scale: number; move(x: number, y: number): void; edit(id: string): void; children: ReactNode
}) {
  const offset = useSharedValue({ x: 0, y: 0 })
  const gesture = usePanGesture({
    activateAfterLongPress: 300,
    onUpdate: event => {
      'worklet'
      offset.value = { x: event.translationX, y: event.translationY }
    },
    onDeactivate: event => {
      'worklet'
      if (!event.canceled && (offset.value.x || offset.value.y)) scheduleOnRN(move, offset.value.x / scale, offset.value.y / scale)
      offset.value = { x: 0, y: 0 }
    },
  })
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value.x }, { translateY: offset.value.y }, { scale }],
  }))
  return <GestureDetector gesture={gesture}>
    <Animated.View style={[{ position: 'absolute', left: step.x * scale, top: step.y * scale, ...SIZE, transformOrigin: 'top left' }, animated]}>
      <Press label={step.title} onPress={() => edit(step.id)}
        style={{ flex: 1, borderRadius: radius.medium, backgroundColor: colors.raised, paddingHorizontal: 14, justifyContent: 'center', gap: 4 }}>
        {children}
      </Press>
    </Animated.View>
  </GestureDetector>
}

export function StepEditor({ flow, id }: { flow: Workflow; id: string }) {
  const { mirror, online } = useConversations()
  const agents = useAgents()
  const current = flow.steps.find(s => s.id === id)
  const [original] = useState(current)
  const [kind, choose] = useState<StepKind>(current?.kind ?? 'agent')
  const [title, name] = useState(current?.title ?? '')
  const [text, write] = useState(current?.text ?? '')
  const [agent, assign] = useState(current?.agent ?? LEAD)
  const parents = flow.steps.filter(s => s.kind !== 'end' && (s.kind !== 'check' || flow.links.filter(l => l.from === s.id).length < 2))
  const [after, follow] = useState(parents.at(-1)?.id ?? 'start')
  const [branch, pick] = useState<FlowLink['when']>()
  const check = parents.find(s => s.id === after)?.kind === 'check'
  const free = branches.filter(b => !flow.links.some(l => l.from === after && l.when === b))
  const when = check ? free.find(b => b === branch) ?? free[0] : undefined
  const [error, report] = useState('')
  if (id !== '~' && !current) return <Problem message={t('This step no longer exists.')} />
  return <>
    {kind !== 'start' && <Group title={t('Kind of step')}>
      {KINDS.filter(k => k !== 'start').map(k => <Row size="medium" key={k} title={t(kinds[k])} selected={kind === k} onPress={() => choose(k)} />)}
    </Group>}
    <Field above label={t('Title')} maxLength={LIMITS.title} value={title} onChangeText={name} />
    <Field above multiline label={t(kind === 'check' ? 'A question with the answer yes or no' : kind === 'ask' ? 'What to ask you' :
      kind === 'end' ? 'How to show the result (optional)' : kind === 'start' ? 'What you give at the beginning' : kind === 'script' ? 'Command to run' : 'Instructions')}
      maxLength={LIMITS.text} value={text} onChangeText={write} />
    {(kind === 'agent' || kind === 'check') && <Group title={t('Who does it')}>
      {Object.entries(agents).map(([key, a]) => <Row size="medium" key={key} title={a.name} selected={agent === key} onPress={() => assign(key)} />)}
    </Group>}
    {!current && <Group title={t('After step')}>
      {parents.map(s => <Row key={s.id} title={s.title} selected={s.id === after} onPress={() => follow(s.id)} />)}
      {check && free.map(b => <Row key={b} title={way(b)} selected={when === b} onPress={() => pick(b)} />)}
    </Group>}
    <Action label={t('Save')} disabled={!online || !title.trim()} work={async () => {
      if (current && original && (['title', 'text', 'kind', 'agent'] as const).some(key => current[key] !== original[key]))
        throw new Error(t('Someone has just changed this workflow. Try again.'))
      const change = { kind, title, text, agent }
      if (!current && !parents.some(s => s.id === after)) throw new Error(t('This step no longer exists.'))
      await mirror.editWorkflow(flow.id, current ? [{ op: 'change', id, change }] :
        append(flow, { ...change, id: newId(), x: 0, y: 0 }, after, when))
      router.back()
    }} />
    <Problem message={error} />
    {current && current.kind === kind && kind !== 'end' && (kind === 'check' ? branches : [undefined]).map(b =>
      <Group key={b ?? 'all'} title={way(b)}>
        {destinations(flow, id).map(target => <Row key={target.id} title={target.title} disabled={!online}
          selected={flow.links.some(l => l.from === id && l.to === target.id && l.when === b)}
          onPress={() => {
            report('')
            void mirror.editWorkflow(flow.id, toggleLink(flow, { from: id, to: target.id, when: b })).catch(e => report(e.message))
          }} />)}
      </Group>)}
    {current && kind !== 'start' && <Action danger label={t('Remove the step')} disabled={!online} work={async () => {
      await mirror.editWorkflow(flow.id, [{ op: 'remove', id }])
      router.back()
    }} />}
  </>
}
