import { BODY_RADIUS, BotEngine, EXPRESSIONS, HALF_VIEWBOX, SHAPES } from '@meowsora/bloub'
import { memo, useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo } from 'react-native'
import Svg, { G, Path } from 'react-native-svg'
import { type AgentId, useAgent } from '../../src/lib/agents'

const PAPER = '#191621'
const FPS = 24
const BOX = HALF_VIEWBOX * 2

type Props = {
  agent?: AgentId
  size: number
  /** Mruga i rozgląda się; w listach postacie stoją. */
  live?: boolean
}

/** Postać agenta: ten sam silnik co na komputerze, narysowany przez react-native-svg. */
export const Face = memo(function Face({ agent, size, live = false }: Props) {
  const { shape, color, expression } = useAgent(agent)
  const engine = useMemo(() => {
    const radii = SHAPES.find(({ id }) => id === shape)?.radii ?? null
    const look = EXPRESSIONS.find(({ id }) => id === expression) ?? null
    return new BotEngine(BODY_RADIUS, 'idle', radii, look)
  }, [shape, expression])
  const [time, setTime] = useState(1)

  useEffect(() => {
    if (!live) return
    let stopped = false
    let frame = 0
    let last = 0
    const start = performance.now()
    const tick = () => {
      if (stopped) return
      frame = requestAnimationFrame(tick)
      const passed = (performance.now() - start) / 1000
      if (passed - last < 1 / FPS) return
      last = passed
      setTime(1 + passed)
    }
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => !still && tick())
    return () => {
      stopped = true
      cancelAnimationFrame(frame)
    }
  }, [live])

  const { bodyPath, eyes } = engine.sample(time)
  return (
    <Svg width={size} height={size} viewBox={`${-HALF_VIEWBOX} ${-HALF_VIEWBOX} ${BOX} ${BOX}`}>
      <Path d={bodyPath} fill={color} />
      {eyes.map(({ side, matrix, alpha, d }) => (
        <G key={side} transform={matrix} opacity={alpha}>
          <Path d={d} fill={PAPER} />
        </G>
      ))}
    </Svg>
  )
})
