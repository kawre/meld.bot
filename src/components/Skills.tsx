import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { LIMITS, slugOf } from '../../core/skills.js'
import { t } from '../i18n'
import { emptySkill, inheritedSkills, keepSkill, type SkillDraft, skillFromFile } from '../lib/skills'
import type { Skill } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'

type Props = {
  skills: Skill[]
  onChange(skills: Skill[]): void
  /** Those the agent has from the global list; they are only shown here. */
  common?: Skill[]
}

/** A list of skills being edited. It is saved together with the window it lies in. */
export function Skills({ skills, onChange, common = [] }: Props) {
  const [draft, setDraft] = useState<SkillDraft | null>(null)
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const full = skills.length >= LIMITS.count
  const inherited = inheritedSkills(skills, common)

  async function load(chosen?: File) {
    if (!chosen) return
    setError('')
    try {
      setDraft(await skillFromFile(chosen, () => chosen.text()))
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <div className="skills">
      <ul>
        {skills.map((skill) => (
          <li key={skill.id}>
            <Row icon="skill" label={t('Edit: {name}', { name: skill.name })} title={skill.name} note={skill.about} trail={<Icon name="chevronRight" size={15} />} onPress={() => setDraft(skill)} />
          </li>
        ))}
        {inherited.map((skill) => (
          <li key={skill.id} className="skill-common">
            <Icon name="skill" size={17} />
            <span className="ui-row-text">
              <span className="ui-row-title">{skill.name}</span>
              <small>{t('For all agents')}</small>
            </span>
          </li>
        ))}
      </ul>
      {!full && (
        <div className="skill-actions">
          <Button kind="soft" size="tiny" icon="add" label={t('New skill')} onPress={() => setDraft(emptySkill)} />
          <Button kind="quiet" size="tiny" icon="file" label={t('From a file')} title={t('A SKILL.md file from another agent program or any text file')} onPress={() => file.current?.click()} />
        </div>
      )}
      <input
        ref={file}
        type="file"
        accept=".md,.txt,text/markdown,text/plain"
        hidden
        onChange={({ target }) => {
          void load(target.files?.[0])
          target.value = ''
        }}
      />
      {error && <p className="error" role="alert">{error}</p>}
      {/* A form cannot lie inside another one, so the window is drawn outside. */}
      {draft && createPortal(
        <SkillEditor
          draft={draft}
          onSave={(next) => {
            onChange(keepSkill(skills, next))
            setDraft(null)
          }}
          onRemove={draft.id ? () => {
            onChange(skills.filter(({ id }) => id !== draft.id))
            setDraft(null)
          } : undefined}
          onClose={() => setDraft(null)}
        />,
        document.body,
      )}
    </div>
  )
}

type EditorProps = { draft: SkillDraft; /** Throws when something is missing. */ onSave(skill: SkillDraft): void; onRemove?(): void; onClose(): void }

function SkillEditor({ draft, onSave, onRemove, onClose }: EditorProps) {
  const [name, setName] = useState(draft.name)
  const [error, setError] = useState('')
  const slug = slugOf(name)
  return (
    <Sheet title={draft.id ? draft.name : t('New skill')} onClose={onClose}>
      <form
        className="ui-sheet-form"
        onSubmit={(event) => {
          event.preventDefault()
          // Through the portal it would also reach the form of the window below.
          event.stopPropagation()
          const form = new FormData(event.currentTarget)
          const [about, text] = ['about', 'text'].map((field) => String(form.get(field)))
          try {
            onSave({ id: draft.id, name, about, text })
          } catch (reason) {
            setError((reason as Error).message)
          }
        }}
      >
        <div className="ui-sheet-content">
          <Field above label={t('Name')} value={name} maxLength={LIMITS.name} required autoComplete="off" placeholder={t('E.g. Weekly menu')} onChange={({ target }) => setName(target.value)} />
          <Field above label={t('When to use it')} name="about" defaultValue={draft.about} maxLength={LIMITS.about} required autoComplete="off" placeholder={t('E.g. When I ask what to cook this week')} />
          <Field
            above
            multiline
            label={t('What to do')}
            name="text"
            rows={9}
            maxLength={LIMITS.text}
            required
            defaultValue={draft.text}
            placeholder={t('E.g. Plan seven dinners for two people, no fish. End with a shopping list grouped by shop section.')}
          />
          <p>{slug ? t('The agent uses it by itself when it fits. You can also start a message with /{slug}.', { slug }) : t('The agent uses it by itself when it fits.')}</p>
        </div>
        {error && <p className="ui-sheet-message error" role="alert">{error}</p>}
        <div className="ui-sheet-actions">
          <Button submit label={draft.id ? t('Done') : t('Add')} />
          {onRemove && <Button kind="quiet" size="small" danger label={t('Remove skill')} onPress={onRemove} />}
        </div>
      </form>
    </Sheet>
  )
}
