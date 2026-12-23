import { useState } from 'react'
import { t } from '../i18n'
import { saveShared } from '../lib/api'
import type { Shared, Status } from '../types'
import { Field } from '../ui/Field'
import { SaveForm } from './SaveForm'
import { Skills } from './Skills'

type Props = { shared: Shared; online: boolean; onStatus(status: Status): void }

/** The page of the server settings with what every agent knows and can do, besides its own settings. */
export function SharedSettings({ shared, online, onStatus }: Props) {
  // The version the draft is based on, so a later change on another device is not silently overwritten.
  const [seen, setSeen] = useState(shared)
  const [notes, setNotes] = useState(shared.notes)
  const [skills, setSkills] = useState(shared.skills)

  function start(next: Shared) {
    setSeen(next)
    setNotes(next.notes)
    setSkills(next.skills)
  }
  // An untouched draft follows the server.
  if (shared.rev > seen.rev && notes === seen.notes && skills === seen.skills) start(shared)

  return (
    <SaveForm
      action={t('Save')}
      disabled={!online}
      onSave={async () => {
        const status = await saveShared({ notes, skills, rev: seen.rev })
        onStatus(status)
        start(status.shared!)
      }}
    >
      {!online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>}
      <p>{t("Every agent gets these. An agent's own instructions and skills come first and are in that agent's settings.")}</p>
      <Field
        above
        multiline
        label={t('Instructions')}
        name="notes"
        rows={5}
        maxLength={4000}
        value={notes}
        onChange={({ target }) => setNotes(target.value)}
        placeholder={t('E.g. My name is Anna. I live in Warsaw. Be brief and avoid jargon.')}
      />
      <div className="ui-field">
        {t('Skills')}
        <Skills skills={skills} onChange={setSkills} />
      </div>
    </SaveForm>
  )
}
