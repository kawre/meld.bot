import { BloubBot } from '@meowsora/bloub'
import { PlushBot } from '@meowsora/bloub/plush'
import { ArrowUpLeft } from 'lucide-react'
import { memo, useSyncExternalStore, type CSSProperties } from 'react'
import { type Agent, type AgentId, useAgent } from '../lib/agents'
import { Drops } from './Drops'

const motion = matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (update: () => void) => {
  motion.addEventListener('change', update)
  return () => motion.removeEventListener('change', update)
}
const reduced = () => motion.matches

export const useReducedMotion = () => useSyncExternalStore(subscribe, reduced)

type FaceProps = {
  look: Pick<Agent, 'shape' | 'color' | 'expression'>
  size: number
  busy?: boolean
  plush?: boolean
  wink?: boolean
}

export function Face({ look: { shape, color, expression }, size, busy, plush, wink }: FaceProps) {
  const still = useReducedMotion()
  const face = { shape, color, expression, size, fps: 30 }
  return (
    <span className="agent-face" data-working={busy} aria-hidden="true" style={plush ? undefined : { width: size, height: size }}>
      {plush ? (
        <PlushBot {...face} follow={false} frozenAt={still ? 1 : undefined}
          initialPhase={(shape.length * 1.7) % 9} eyeScale={1.2} state={wink && !still ? 'wink' : 'idle'} />
      ) : busy ? (
        <Drops color={color} />
      ) : (
        <BloubBot {...face} paper="#191621" state="idle" frozenAt={1} />
      )}
    </span>
  )
}

export const Avatar = memo(function Avatar({ agent, ...props }: Omit<FaceProps, 'look'> & { agent?: AgentId }) {
  return <Face look={useAgent(agent)} {...props} />
})

/** Pusta rozmowa: sam agent i podpowiedzi. */
export function Welcome({ agent, insert }: { agent: AgentId; insert(text: string): void }) {
  const { name, role, color, prompts } = useAgent(agent)
  return (
    <div className="welcome">
      <section className="hero" aria-labelledby="hero-title" style={{ '--tint': color } as CSSProperties}>
        <Avatar key={agent} agent={agent} size={208} plush />
        <h1 id="hero-title">{name}</h1>
        <p>{role}</p>
        <div className="starters" role="group" aria-label={`Podpowiedzi · ${name}`}>
          {prompts.map(([title, text]) => (
            <button type="button" key={title} onClick={() => insert(text)}>
              <ArrowUpLeft size={15} />{title}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
