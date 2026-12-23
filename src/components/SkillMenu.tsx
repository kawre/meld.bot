import { useImperativeHandle, useState, type KeyboardEvent, type Ref } from 'react'
import { slugOf } from '../../core/skills.js'
import { t } from '../i18n'
import type { Skill } from '../types'
import { Row } from '../ui/Row'

export type SkillMenuHandle = { /** Returns true when the key was meant for the menu. */ onKey(event: KeyboardEvent): boolean }

type Props = {
  ref: Ref<SkillMenuHandle>
  skills: Skill[]
  /** What was typed after the slash. */
  query: string
  onPick(skill: Skill): void
  onClose(): void
}

/** Skills to pick from while typing "/" at the start of a message. Focus stays in the message field. */
export function SkillMenu({ ref, skills, query, onPick, onClose }: Props) {
  const found = skills.filter(({ name }) => slugOf(name).includes(query.toLowerCase()))
  const [choice, setChoice] = useState(0)
  const at = Math.min(choice, found.length - 1)
  useImperativeHandle(ref, () => ({
    onKey(event) {
      if (found.length === 0) return false
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
      if (step) setChoice((at + step + found.length) % found.length)
      else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') onPick(found[at])
      else if (event.key === 'Escape') onClose()
      else return false
      event.preventDefault()
      return true
    },
  }))
  if (found.length === 0) return null
  return (
    <div className="ui-menu skill-menu" role="listbox" aria-label={t('Skills')}>
      {found.map((skill, index) => (
        <Row
          key={skill.id}
          role="option"
          aria-selected={index === at}
          selected={index === at}
          tabIndex={-1}
          icon="skill"
          title={skill.name}
          note={skill.about}
          // A press must not take focus from the field, or the keyboard on a phone would hide.
          onPointerDown={(event) => event.preventDefault()}
          onPress={() => onPick(skill)}
        />
      ))}
    </div>
  )
}
