import { useState } from 'react'
import { t } from '../i18n'
import { saveShared } from '../lib/api'
import type { Shared, Status } from '../types'
import { Field } from '../ui/Field'
import { Sheet } from '../ui/Sheet'
import { SaveForm } from './ServerSettings'
import { Skills } from './Skills'

type Props = { shared: Shared; onStatus(status: Status): void; onClose(): void }

/** What every agent knows and can do, besides its own settings. */
export function SharedSettings({ shared, onStatus, onClose }: Props) {
  // The state from when the window was opened. A later change on another device is not silently overwritten.
  const [seen] = useState(shared)
  const [skills, setSkills] = useState(seen.skills)
  return (
    <Sheet title={t('For all agents')} onClose={onClose}>
      <SaveForm
        action={t('Save')}
        onSave={async (field) => {
          onStatus(await saveShared({ notes: field('notes'), skills, rev: seen.rev }))
          onClose()
        }}
      >
        <Field
          above
          multiline
          label={t('Instructions')}
          name="notes"
          rows={5}
          maxLength={4000}
          defaultValue={seen.notes}
          placeholder={t('E.g. My name is Anna. I live in Warsaw. Be brief and avoid jargon.')}
        />
        <div className="ui-field">
          {t('Skills')}
          <Skills skills={skills} onChange={setSkills} />
        </div>
        <p>{t('An agent can also have instructions and skills of its own. They are in its settings and come before these.')}</p>
      </SaveForm>
    </Sheet>
  )
}
