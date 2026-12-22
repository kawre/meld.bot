import { BloubBot } from '@meowsora/bloub'
import { PlushBot } from '@meowsora/bloub/plush'
import { ArrowUpLeft, Check } from 'lucide-react'
import { memo, useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react'

export const agents = {
  meldbot: {
    name: 'Meld Bot', role: 'Na co dzień', shape: 'ghost', color: '#B49AFF', expression: 'curious',
    prompts: [
      ['Wyjaśnij mi', 'Wyjaśnij mi na prostym przykładzie, jak działa '],
      ['Podsuń pomysły', 'Zaproponuj trzy różne pomysły na '],
    ],
  },
  byte: {
    name: 'Byte', role: 'Kod', shape: 'squircle', color: '#58DFBD', expression: 'attentive',
    prompts: [
      ['Znajdź błąd', 'Znajdź przyczynę błędu i pokaż najmniejszą poprawkę. Oto kod i komunikat błędu:\n'],
      ['Napisz testy', 'Napisz testy dla tego kodu, uwzględniając przypadki brzegowe:\n'],
    ],
  },
  luna: {
    name: 'Luna', role: 'Pisanie', shape: 'cloud', color: '#FF92B6', expression: 'happy',
    prompts: [
      ['Skróć tekst', 'Skróć ten tekst o połowę, zachowując mój styl i najważniejsze informacje:\n'],
      ['Napisz e-mail', 'Napisz krótki, uprzejmy e-mail w sprawie '],
    ],
  },
  atlas: {
    name: 'Atlas', role: 'Planowanie', shape: 'triangle', color: '#FFB444', expression: 'proud',
    prompts: [
      ['Ułóż plan', 'Rozpisz na konkretne kroki, jak osiągnąć ten cel: '],
      ['Porównaj opcje', 'Porównaj koszty, czas i ryzyko tych opcji. Którą warto wybrać?\n'],
    ],
  },
} as const

export type AgentId = keyof typeof agents
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (update: () => void) => {
  motion.addEventListener('change', update)
  return () => motion.removeEventListener('change', update)
}
const reduced = () => motion.matches

type FaceProps = { agent?: AgentId; size: number; busy?: boolean; /** Animowana twarz; `busy` zamienia ją w trzy kropki. */ alive?: boolean; plush?: boolean; wink?: boolean }

export const Avatar = memo(function Avatar({ agent = 'meldbot', size, busy, alive, plush, wink }: FaceProps) {
  const { shape, color, expression } = agents[agent]
  const still = useSyncExternalStore(subscribe, reduced)
  const face = { shape, color, expression, size, fps: 30 }
  return (
    <span className="agent-face" aria-hidden="true" style={plush ? undefined : { width: size, height: size }}>
      {plush ? (
        <PlushBot {...face} follow={!still} frozenAt={still ? 1 : undefined}
          initialPhase={Object.keys(agents).indexOf(agent) * 1.7} eyeScale={1.2} state={wink && !still ? 'wink' : 'idle'} />
      ) : (
        <BloubBot {...face} paper="#191621" state={busy ? 'thinking' : 'idle'} frozenAt={still || !(busy || alive) ? 1 : undefined} />
      )}
    </span>
  )
})

type PickerProps = { selected: AgentId; choose(id: AgentId): void; insert(text: string): void }

export function Welcome({ selected, choose, insert }: PickerProps) {
  const [wink, setWink] = useState<AgentId | null>(null)
  useEffect(() => {
    if (!wink) return
    const timer = setTimeout(() => setWink(null), 650)
    return () => clearTimeout(timer)
  }, [wink])

  return (
    <div className="welcome">
      <section className="team" aria-labelledby="team-title">
        <h1 id="team-title">Z kim dziś pogadasz?</h1>
        <div className="agents" role="group" aria-label="Wybierz agenta">
          {(Object.keys(agents) as AgentId[]).map((id) => {
            const { name, role, color } = agents[id]
            return (
              <button type="button" key={id} aria-pressed={selected === id} onClick={() => { choose(id); setWink(id) }}
                style={{ '--tint': color } as CSSProperties}>
                <Avatar agent={id} size={168} plush wink={wink === id} />
                <strong>{name}{selected === id && <Check size={13} strokeWidth={3} />}</strong>
                <small>{role}</small>
              </button>
            )
          })}
        </div>
        <div className="starters" role="group" aria-label={`Podpowiedzi · ${agents[selected].name}`}>
          {agents[selected].prompts.map(([title, text]) => (
            <button type="button" key={title} onClick={() => insert(text)}>
              <ArrowUpLeft size={15} />{title}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
