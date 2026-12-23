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
/** Jak długo dotknięta postać ma inny wyraz oczu, w milisekundach. */
const GLANCE = 1100
/** Bez samodzielnego mrugania i rozglądania się. */
const STILL = { yaw: 0, pitch: 0, mix: 0, spin: 0, wander: 0, blink: 0 }

type Props = { agent?: AgentId; /** Wygląd, którego jeszcze nikt nie zapisał. */ look?: Appearance; size: number; variant?: 'flat' | 'companion' }

/**
 * Postać agenta: ten sam silnik co na komputerze, narysowany przez react-native-svg.
 * Stoi nieruchomo; dotknięta na chwilę zmienia wyraz oczu na losowy i wraca do swojego.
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
  // Czas postaci płynie tylko wtedy, gdy zmienia się jej wyraz.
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
    // Samo patrzy na dotyk, więc przycisk pod spodem i przewijanie działają jak zwykle.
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
