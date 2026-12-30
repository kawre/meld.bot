import { BODY_RADIUS, BotEngine, EXPRESSIONS, HALF_VIEWBOX, SHAPES } from '@meowsora/bloub'
import { type ComponentRef, memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Dimensions, Image, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg'
import { type AgentId, useAgent } from '../../src/lib/agents'
import { attended, directionTo, onAttend } from '../../src/lib/gaze'
import type { Appearance } from '../../src/skin/contract'
import { ahead, dress, fits, FUR_SIDE, glances, PAPER, styleOf, toward, up } from '../../src/skin/bloub/values'
import { eyeInk, gradients, shade, silhouette } from '../../src/skin/bloub/material'
import { fur } from './fur'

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
  return <Character look={look ?? own} size={size} variant={variant} />
})

function Character({ look, size, variant }: Props & { look: Appearance }) {
  const id = useId()
  const { shape, color, expression } = dress(look)
  const style = styleOf(look)
  const jelly = style === 'jelly'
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

  const seat = useRef<ComponentRef<typeof View>>(null)
  useEffect(() => {
    if (reduced || variant !== 'companion') return
    const watch = () => {
      const point = attended()
      seat.current?.measureInWindow((x, y, width, height) => {
        if (!seat.current || point !== attended()) return
        const from = { x: x + width / 2, y: y + height / 2 }
        engine.setLook(point ? toward(directionTo(from, point, Dimensions.get('window'))) : up, clock.current, 0)
        clock.current += 0.001
        setTime(clock.current)
      })
    }
    watch()
    return onAttend(watch)
  }, [engine, reduced, variant])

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
  const d = jelly ? silhouette(bodyPath) : bodyPath
  const side = FUR_SIDE * size / span
  const coat = { position: 'absolute', width: side, height: side, left: size * (0.5 + (fit?.x ?? 0)) - side / 2, top: size * (0.5 + (fit?.y ?? 0)) - side / 2 } as const
  return (
    // It watches touches by itself, so the button beneath and scrolling work as usual.
    <View ref={seat} onTouchStart={glance} onTouchEnd={release} onTouchCancel={release}>
      {style === 'plush' && <>
        <Image source={fur[shape].body} tintColor={color} fadeDuration={0} style={coat} />
        <Image source={fur[shape].shade} fadeDuration={0} style={coat} />
      </>}
      <Svg width={size} height={size} viewBox={viewBox}>
        {jelly ? (
          <G strokeLinejoin="round">
            <Defs>
              {gradients.map(({ name, stops }) => (
                <LinearGradient key={name} id={`${name}-${id}`} x1="25%" y1="0%" x2="75%" y2="100%">
                  {stops.map(([offset, color, opacity]) => (
                    <Stop key={offset} offset={`${offset}%`} stopColor={color} stopOpacity={opacity} />
                  ))}
                </LinearGradient>
              ))}
              <ClipPath id={`cut-${id}`}><Path d={d} /></ClipPath>
            </Defs>
            <Path d={d} fill={color} fillOpacity={0.85} stroke={shade} strokeOpacity={0.25} strokeWidth={5} />
            <Path d={d} fill={`url(#tint-${id})`} stroke={`url(#rim-${id})`} strokeWidth={3} />
            <G clipPath={`url(#cut-${id})`}>
              <Path d={d} fill="none" stroke={color} strokeWidth={21} opacity={0.58} />
              <Path d={d} fill="none" transform="translate(-2 -2) scale(.93 .91)" stroke={`url(#light-${id})`} strokeWidth={6} />
              <Path d={d} fill="none" transform="translate(2 2) scale(.97)" stroke={`url(#rim-${id})`} strokeWidth={2} opacity={0.72} />
            </G>
          </G>
        ) : style === 'flat' && <Path d={bodyPath} fill={color} />}
        {eyes.map(({ side, matrix, alpha, d }) => (
          <G key={side} transform={matrix} opacity={alpha}>
            <Path d={d} fill={style === 'flat' ? PAPER : eyeInk} />
          </G>
        ))}
      </Svg>
    </View>
  )
}
