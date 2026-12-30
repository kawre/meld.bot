import { router } from 'expo-router'
import { type ReactNode, useMemo, useState } from 'react'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { boundsOf, into, linkPath, linkRoutes, outOf } from '../../src/lib/flow/geometry'
import { Alert, ScrollView, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { SIZE, snap, usesModel } from '../../core/flow'
import { radius } from '../../src/design/tokens'
import { fromServer, t } from '../../src/i18n'
import type { FlowLink, FlowRun, FlowStep, Workflow } from '../../src/types'
import { useConversations } from './chats'
import { kinds, states } from './flow'
import { OwnModel } from './OwnModel'
import { Group, Problem } from './Panel'
import { colors } from './theme'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { Round } from './ui/Round'
import { Row } from './ui/Row'

const way = (when?: FlowLink['when']) => when ? t(when === 'yes' ? 'Yes' : 'No') : t('What comes next')

/** Keep the desktop coordinates. The list below also exposes overlapped nodes and branch destinations. */
export function Board({ flow, run, edit }: { flow: Workflow; run?: FlowRun; edit(id: string): void }) {
  const { steps, links } = flow
  const { mirror } = useConversations()
  const [scale, zoom] = useState(1)
  const [error, report] = useState('')
  const routes = useMemo(() => linkRoutes(flow), [flow])
  const { x, y, width, height } = boundsOf(routes ? [...steps, ...Array.from(routes.values()).flat()] : steps)
  const nodes = steps.map(s => ({ ...s, x: s.x - x, y: s.y - y }))
  const byId = new Map(steps.map(s => [s.id, s]))
  return <>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Round icon="less" label={t('Zoom out')} disabled={scale <= 0.4} onPress={() => zoom(Math.max(0.4, scale - 0.2))} />
      <Round icon="fit" label={t('Actual size')} onPress={() => zoom(1)} />
      <Round icon="add" label={t('Zoom in')} disabled={scale >= 1.4} onPress={() => zoom(Math.min(1.4, scale + 0.2))} />
    </View>
    <Problem message={error} />
    {width * height < 6000000 && <ScrollView horizontal nestedScrollEnabled>
      <ScrollView nestedScrollEnabled style={{ maxHeight: 340 }}>
        <View style={{ width: width * scale, height: height * scale }}>
          <Svg width={width * scale} height={height * scale} viewBox={`${x} ${y} ${width} ${height}`}>
            {links.map((link, i) => {
              const { from, to, when } = link
              const path = linkPath(outOf(byId.get(from)!, when), into(byId.get(to)!), routes?.get(link))
              return <Path key={i} d={path + ' m-7 -4 l7 4 -7 4'}
                stroke={colors.muted} strokeWidth={2} strokeDasharray={when === 'no' ? '5 4' : undefined} fill="none" />
            })}
          </Svg>
          {nodes.map(s => <Movable key={s.id} step={s} scale={scale} edit={edit} move={(dx, dy) => {
            report('')
            void mirror.editWorkflow(flow.id, [{ op: 'move', id: s.id, x: snap(s.x + x + dx), y: snap(s.y + y + dy) }]).catch(e => report(e.message))
          }}>
            <Label kind="footnote" muted numberOfLines={1}>{[t(kinds[s.kind]), usesModel(s) && 'Meld Bot'].filter(Boolean).join(' · ')}</Label>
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

export function StepDetails({ flow, id }: { flow: Workflow; id: string }) {
  const { mirror, status } = useConversations()
  const step = flow.steps.find(s => s.id === id)
  if (!step) return <Problem message={t('This step no longer exists.')} />
  const next = flow.links.filter(l => l.from === id)
  return <>
    <Label muted>{[t(kinds[step.kind]), usesModel(step) && 'Meld Bot'].filter(Boolean).join(' · ')}</Label>
    {!!step.text && <Label selectable>{step.text}</Label>}
    {usesModel(step) && status?.stepModels && <OwnModel status={status} chosen={step.job} title={t('Model in this step')}
      note={t('Applies from the next run. The memory and instructions of Meld Bot stay.')}
      apply={job => void mirror.editWorkflow(flow.id, [{ op: 'assign', id, job }]).catch((error: Error) => Alert.alert(t('Something went wrong'), fromServer(error.message)))} />}
    {next.length > 0 && <Group title={t('What comes next')}>
      {next.map(l => <Row key={l.to + l.when} title={flow.steps.find(s => s.id === l.to)?.title} note={l.when && t(l.when === 'yes' ? 'Yes' : 'No')}
        onPress={() => router.push({ pathname: '/workflows', params: { id: flow.id, step: l.to } })} />)}
    </Group>}
  </>
}
