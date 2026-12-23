import { BODY_RADIUS, BotEngine, EXPRESSIONS, HALF_VIEWBOX, SHAPES } from '@meowsora/bloub'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import Svg, { G, Path } from 'react-native-svg'
import { type AgentId, useAgent } from '../../src/lib/agents'
import type { Appearance } from '../../src/skin/contract'
import { ahead, dress, fits, glances, PAPER, up } from '../../src/skin/bloub/values'

const BOX = HALF_VIEWBOX * 2
const find = (id: string) => EXPRESSIONS.find((one) => one.id === id) ?? null
/** How long a touched character keeps a different look in its eyes, in milliseconds. */
const GLANCE = 1100
/** No blinking or looking around by itself. */
const STILL = { yaw: 0, pitch: 0, mix: 0, spin: 0, wander: 0, blink: 0 }

type Props = { agent?: AgentId; /** A look nobody has saved yet. */ look?: Appearance; size: number; variant?: 'flat' | 'companion' }

/**
 * The agent's character: the same engine as on the computer, drawn by react-native-svg.
 * It stands still; when touched, its eyes briefly change to a random expression and then return to their own.
 */
export const Face = memo(function Face({ agent, look, size, variant }: Props) {
  const own = useAgent(agent)
  const { shape, color, expression } = dress(look ?? own)
  const fit = variant && fits.get(shape)
  const span = BOX / (fit?.scale ?? 1)
  const viewBox = `${-span * (0.5 + (fit?.x ?? 0))} ${-span * (0.5 + (fit?.y ?? 0))} ${span} ${span}`
  const engine = useMemo(() => {
    const radii = SHAPES.find(({ id }) => id === shape)?.radii ?? null
    const next = new BotEngine(BODY_RADIUS, 'idle', radii, find(expression))
    next.setLook(variant === 'companion' ? up : variant === 'flat' ? ahead : STILL, 0, 0)
    return next
  }, [shape, expression, variant])
  // The character's time runs only while its expression is changing.
  const [time, setTime] = useState(1)
  const clock = useRef(time)
  const frame = useRef(0)
  const reduced = useReducedMotion()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const last = useRef('')
  useEffect(() => () => {
    cancelAnimationFrame(frame.current)
    clearTimeout(timer.current)
  }, [engine])

  const turn = (next: string) => {
    cancelAnimationFrame(frame.current)
    const from = clock.current
    const start = performance.now()
    engine.setExpression(find(next), from)
    const tick = () => {
      const passed = Math.min((performance.now() - start) / 1000, BotEngine.SHAPE_MORPH)
      clock.current = from + passed
      setTime(clock.current)
      if (passed < BotEngine.SHAPE_MORPH) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }
  const glance = () => {
    if (reduced) return
    const others = glances.filter((id) => id !== expression && id !== last.current)
    last.current = others[Math.floor(Math.random() * others.length)]
    clearTimeout(timer.current)
    turn(last.current)
    if (variant !== 'companion') timer.current = setTimeout(() => turn(expression), GLANCE)
  }

  const release = variant === 'companion' && !reduced ? () => turn(expression) : undefined
  const { bodyPath, eyes } = engine.sample(time)
  return (
    // It watches touches by itself, so the button beneath and scrolling work as usual.
    <View onTouchStart={glance} onTouchEnd={release} onTouchCancel={release}>
      <Svg width={size} height={size} viewBox={viewBox}>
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
