import type { Skill } from '../types'
import { t } from '../i18n'
import { type AgentId, useAgent } from '../lib/agents'
import { startersOf } from '../lib/skills'
import { Button } from '../ui/Button'
import { Companion } from './Companion'

/** The first visit to an agent: it peeks over the message field, which waits in the middle, and watches what you write. */
export function Welcome({ agent }: { agent: AgentId }) {
  const { greeting } = useAgent(agent)
  return (
    <div className="welcome column">
      <h1>{greeting}</h1>
      <div className="peek" key={agent}><Companion agent={agent} working={false} size={104} /></div>
    </div>
  )
}

/** Below the field: what to start with. The agent's own skills are there too; the shared ones belong to nobody in particular. */
export function Starters({ agent, skills, insert }: { agent: AgentId; skills?: Skill[]; insert(text: string): void }) {
  const { name, prompts } = useAgent(agent)
  return (
    <div className="starters column" role="group" aria-label={t('Suggestions · {name}', { name })}>
      {startersOf(prompts, skills).map(([title, text]) => <Button key={title} kind="soft" size="small" label={title} onPress={() => insert(text)} />)}
    </div>
  )
}
