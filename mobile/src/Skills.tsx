import { File } from 'expo-file-system'
import { useState } from 'react'
import { LIMITS } from '../../core/skills'
import { t } from '../../src/i18n'
import { emptySkill, inheritedSkills, keepSkill, skillFromFile, type SkillDraft } from '../../src/lib/skills'
import type { Skill } from '../../src/types'
import { Action, Group } from './Panel'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Label } from './ui/Label'
import { Row } from './ui/Row'

export function Skills({ skills, change, common = [], editing }: { skills: Skill[]; common?: Skill[]; change(next: Skill[]): void; editing(open: boolean): void }) {
  const [draft, write] = useState<SkillDraft>()
  function set(next: SkillDraft | undefined) {
    editing(!!next)
    write(next)
  }
  return <Group title={t('Skills')}>
    <Label muted kind="footnote">{t('Save changes to keep your skills.')}</Label>
    {draft ? <>
      <Field above label={t('Name')} maxLength={LIMITS.name} value={draft.name} onChangeText={name => set({ ...draft, name })} />
      <Field above label={t('When to use it')} maxLength={LIMITS.about} value={draft.about} onChangeText={about => set({ ...draft, about })} />
      <Field above multiline label={t('Instructions')} maxLength={LIMITS.text} value={draft.text} onChangeText={text => set({ ...draft, text })} />
      <Action label={t('Done')} work={async () => { change(keepSkill(skills, draft)); set(undefined) }} />
      {draft.id && <Action danger label={t('Remove skill')} work={async () => { change(skills.filter(s => s.id !== draft.id)); set(undefined) }} />}
      <Button kind="quiet" label={t('Cancel')} onPress={() => set(undefined)} />
    </> : <>
      {skills.map(skill => <Row key={skill.id} icon="skill" title={skill.name} note={skill.about} onPress={() => set(skill)} />)}
      {inheritedSkills(skills, common).map(skill => <Label muted key={skill.id}>{skill.name} · {t('For all agents')}</Label>)}
      <Button disabled={skills.length >= LIMITS.count} kind="raised" icon="add" label={t('New skill')} onPress={() => set(emptySkill)} />
      <Action disabled={skills.length >= LIMITS.count} label={t('From a file')} work={async () => {
        const picked = await File.pickFileAsync({ multipleFiles: true })
        if (picked.canceled) return
        let next = skills
        for (const file of picked.result) next = keepSkill(next, await skillFromFile(file, () => file.text()))
        change(next)
      }} />
    </>}
  </Group>
}
