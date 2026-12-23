import { useState, type CSSProperties } from 'react'
import { type AgentId, agentColors } from '../lib/agents'
import { useAccounts } from '../lib/useAccounts'
import { useAgentDraft } from '../lib/useAgentDraft'
import { skin } from '../skin'
import type { Status } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Press } from '../ui/Press'
import { Sheet } from '../ui/Sheet'
import { Switch } from '../ui/Switch'
import { Face } from './Agents'
import { ModelPicker } from './ModelPicker'
import { SaveForm } from './ServerSettings'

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
  const { accounts } = useAccounts(status)
  const { saved, job, setJob, look, change, own, note, ...draft } = useAgentDraft({ agent, status, shape: skin.newShape })
  const [sure, setSure] = useState(false)
  const [error, setError] = useState('')

  async function save(field: (name: string) => string) {
    const { id, status } = await draft.save({ think: field('think') === 'on', notes: field('notes') })
    onStatus(status)
    if (!agent) onCreated(id)
    onClose()
  }

  async function remove(id: AgentId) {
    if (!sure) return setSure(true)
    try {
      onStatus(await draft.remove(id))
      onClose()
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <Sheet title={agent ? look.name || 'Agent' : 'Nowy agent'} onClose={onClose}>
      <SaveForm
        action={agent ? 'Zapisz' : 'Utwórz agenta'}
        onSave={save}
        extra={
          agent &&
          own && (
            <Button
              kind="quiet"
              size="small"
              danger
              label={error || (sure ? 'Na pewno? Jego rozmowy przejmie Meld Bot' : 'Usuń agenta')}
              onPress={() => void remove(agent)}
            />
          )
        }
      >
        {own && (
          <>
            <div className="look">
              <Face look={{ ...look, expression: 'curious' }} size={120} plush />
              <div className="swatches" role="group" aria-label="Kolor">
                {agentColors.map((color, index) => (
                  <Press
                    key={color}
                    label={`Kolor ${index + 1}`}
                    pressed={look.color === color}
                    style={{ '--tint': color } as CSSProperties}
                    onPress={() => change({ color })}
                  />
                ))}
              </div>
              <div className="shapes" role="group" aria-label="Kształt">
                {skin.shapes.map((shape, index) => (
                  <Press key={shape} label={`Kształt ${index + 1}`} pressed={look.shape === shape} onPress={() => change({ shape })}>
                    <Face look={{ shape, color: look.color, expression: 'curious' }} size={34} />
                  </Press>
                ))}
              </div>
            </div>
            <Field
              above
              label="Imię"
              value={look.name}
              maxLength={24}
              required
              autoComplete="off"
              placeholder="Np. Iskra"
              onChange={({ target }) => change({ name: target.value })}
            />
            <Field
              above
              label="W czym pomaga"
              value={look.role}
              maxLength={40}
              required
              autoComplete="off"
              placeholder="Np. Nauka języków"
              onChange={({ target }) => change({ role: target.value })}
            />
          </>
        )}
        <div className="ui-field">
          Model
          <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
        </div>
        {note && <p>{note}</p>}
        <Switch
          name="think"
          label="Zawsze dłużej myśl"
          note="Dokładniejsze odpowiedzi, ale wolniejsze i bardziej obciążają limit"
          defaultChecked={saved?.think}
        />
        <Field
          above
          multiline
          label={own ? 'Jak ma pracować' : 'Własne wskazówki'}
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
      </SaveForm>
    </Sheet>
  )
}
