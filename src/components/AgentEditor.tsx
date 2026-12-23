import { useState, type CSSProperties } from 'react'
import { type AgentId, LEAD, type Look, useAgents } from '../lib/agents'
import { saveTeam } from '../lib/api'
import { useAccounts } from '../lib/useAccounts'
import { skin } from '../skin'
import type { Assignment, Status } from '../types'
import { Face } from './Agents'
import { Modal } from './Modal'
import { ModelPicker } from './ModelPicker'
import { SaveForm } from './ServerSettings'

const colors = ['#B49AFF', '#73B7FF', '#58DFBD', '#A8D95B', '#FFB444', '#FF8A65', '#FF92B6', '#D7D3E0']

type Props = {
  /** Brak oznacza nowego agenta. */
  agent?: AgentId
  status: Status
  onStatus(status: Status): void
  onCreated(id: AgentId): void
  onClose(): void
}

/** Tworzenie i edycja agenta: wygląd, model i wskazówki. Wbudowani mają stałą nazwę i wygląd. */
export function AgentEditor({ agent, status, onStatus, onCreated, onClose }: Props) {
  const agents = useAgents()
  const { accounts } = useAccounts(status)
  // Stan z chwili otwarcia okna. Gdy ktoś zmieni agenta na innym urządzeniu, serwer odrzuci zapis, zamiast zgubić tamtą zmianę.
  const [saved] = useState(() => (agent ? status.agents[agent] : undefined))
  const [job, setJob] = useState<Assignment>(() => {
    const { provider, model } = saved ?? status.agents[LEAD]
    return { provider, model }
  })
  const [look, setLook] = useState<Look>(
    () => (agent && agents[agent]) || { name: '', role: '', shape: skin.newShape, color: colors[1] },
  )
  const [sure, setSure] = useState(false)
  const [error, setError] = useState('')
  const own = !agent || Boolean(agents[agent]?.custom)
  const change = (part: Partial<Look>) => setLook((now) => ({ ...now, ...part }))
  const note = status.providers.find(({ id }) => id === job.provider)?.note

  async function save(field: (name: string) => string) {
    const id = agent ?? `agent-${crypto.randomUUID().slice(0, 8)}`
    const { name, role, shape, color } = look
    const custom = own ? { custom: { name, role, shape, color } } : {}
    onStatus(await saveTeam({ [id]: { ...job, ...custom, think: field('think') === 'on', notes: field('notes'), rev: saved?.rev ?? 0 } }))
    if (!agent) onCreated(id)
    onClose()
  }

  async function remove(id: AgentId) {
    if (!sure) return setSure(true)
    try {
      onStatus(await saveTeam({ [id]: null }))
      onClose()
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <Modal title={agent ? look.name || 'Agent' : 'Nowy agent'} onClose={onClose}>
      <SaveForm
        action={agent ? 'Zapisz' : 'Utwórz agenta'}
        onSave={save}
        extra={
          agent &&
          own && (
            <button type="button" className="quiet danger" onClick={() => void remove(agent)}>
              {error || (sure ? 'Na pewno? Jego rozmowy przejmie Meld Bot' : 'Usuń agenta')}
            </button>
          )
        }
      >
        {own && (
          <>
            <div className="look">
              <Face look={{ ...look, expression: 'curious' }} size={120} plush />
              <div className="swatches" role="group" aria-label="Kolor">
                {colors.map((color, index) => (
                  <button
                    type="button"
                    key={color}
                    aria-label={`Kolor ${index + 1}`}
                    aria-pressed={look.color === color}
                    style={{ '--tint': color } as CSSProperties}
                    onClick={() => change({ color })}
                  />
                ))}
              </div>
              <div className="shapes" role="group" aria-label="Kształt">
                {skin.shapes.map((shape, index) => (
                  <button
                    type="button"
                    key={shape}
                    aria-label={`Kształt ${index + 1}`}
                    aria-pressed={look.shape === shape}
                    onClick={() => change({ shape })}
                  >
                    <Face look={{ shape, color: look.color, expression: 'curious' }} size={34} />
                  </button>
                ))}
              </div>
            </div>
            <label>
              Imię
              <input
                value={look.name}
                maxLength={24}
                required
                autoComplete="off"
                placeholder="Np. Iskra"
                onChange={({ target }) => change({ name: target.value })}
              />
            </label>
            <label>
              W czym pomaga
              <input
                value={look.role}
                maxLength={40}
                required
                autoComplete="off"
                placeholder="Np. Nauka języków"
                onChange={({ target }) => change({ role: target.value })}
              />
            </label>
          </>
        )}
        <div className="field">
          Model
          <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
        </div>
        {note && <p>{note}</p>}
        <label className="switch">
          <span>
            Zawsze dłużej myśl
            <small>Dokładniejsze odpowiedzi, ale wolniejsze i bardziej obciążają limit</small>
          </span>
          <input name="think" type="checkbox" role="switch" defaultChecked={saved?.think} />
        </label>
        <label>
          {own ? 'Jak ma pracować' : 'Własne wskazówki'}
          <textarea
            name="notes"
            rows={4}
            maxLength={4000}
            defaultValue={saved?.notes}
            placeholder={
              own
                ? 'Np. Ucz mnie hiszpańskiego. Poprawiaj błędy i tłumacz je po polsku.'
                : 'Np. Odpowiadaj krócej i zwracaj się do mnie po imieniu.'
            }
          />
        </label>
      </SaveForm>
    </Modal>
  )
}
