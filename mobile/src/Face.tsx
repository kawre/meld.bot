import { BODY_RADIUS, BotEngine, EXPRESSIONS, HALF_VIEWBOX, SHAPES } from '@meowsora/bloub'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import Svg, { G, Path } from 'react-native-svg'
import { type AgentId, useAgent } from '../../src/lib/agents'

const PAPER = '#191621'
const BOX = HALF_VIEWBOX * 2
const find = (id: string) => EXPRESSIONS.find((one) => one.id === id) ?? null
/** Bez samodzielnego mrugania i rozglądania się. */
const STILL = { yaw: 0, pitch: 0, mix: 0, spin: 0, wander: 0, blink: 0 }

type Props = { agent?: AgentId; size: number }

/**
 * Postać agenta: ten sam silnik co na komputerze, narysowany przez react-native-svg.
 * Stoi nieruchomo; tylko dotykana zmienia wyraz oczu, a puszczona wraca do swojego.
 */
export const Face = memo(function Face({ agent, size }: Props) {
  const { shape, color, expression } = useAgent(agent)
  const engine = useMemo(() => {
    const radii = SHAPES.find(({ id }) => id === shape)?.radii ?? null
    const next = new BotEngine(BODY_RADIUS, 'idle', radii, find(expression))
    next.setLook(STILL, 0, 0)
    return next
  }, [shape, expression])
  // Czas postaci płynie tylko wtedy, gdy zmienia się jej wyraz.
  const [time, setTime] = useState(1)
  const clock = useRef(time)
  const frame = useRef(0)
  const reduced = useReducedMotion()
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const turn = useCallback((expression: string) => {
    if (reduced) return
    cancelAnimationFrame(frame.current)
    const from = clock.current
    const start = performance.now()
    engine.setExpression(find(expression), from)
    const tick = () => {
      const passed = Math.min((performance.now() - start) / 1000, BotEngine.SHAPE_MORPH)
      clock.current = from + passed
      setTime(clock.current)
      if (passed < BotEngine.SHAPE_MORPH) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }, [engine, reduced])
  const rest = () => turn(expression)

  const { bodyPath, eyes } = engine.sample(time)
  return (
    // Samo patrzy na dotyk, więc przycisk pod spodem i przewijanie działają jak zwykle.
    <View onTouchStart={() => turn('excited')} onTouchEnd={rest} onTouchCancel={rest}>
      <Svg width={size} height={size} viewBox={`${-HALF_VIEWBOX} ${-HALF_VIEWBOX} ${BOX} ${BOX}`}>
        <Path d={bodyPath} fill={color} />
        {eyes.map(({ side, matrix, alpha, d }) => (
          <G key={side} transform={matrix} opacity={alpha}>
            <Path d={d} fill={PAPER} />
          </G>
        ))}
      </Svg>
    </View>
  )
})
