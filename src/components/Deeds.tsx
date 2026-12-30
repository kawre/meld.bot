import { memo, type ReactNode, type RefObject, useContext, useId, useState } from 'react'
import { fromServer, locale, t, useLanguage } from '../i18n'
import { nameDeed } from '../lib/activity'
import { agentOf, useAgents } from '../lib/agents'
import { taskId } from '../lib/chatTasks'
import { deedStates, describeDeed, iconOf, unfolded } from '../lib/deeds'
import { TaskReferences } from '../lib/taskReferences'
import type { Chat, Deed } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Spinner } from '../ui/Spinner'
import { AdapterIcon } from './AdapterIcon'
import { Avatar } from './Agents'
import { Technical } from './Technical'
import { ThreadIcon } from './ThreadIcon'

type Place = { chat: Chat; open(): void }
type Props = { deeds: Deed[]; talker: string; /** Every row keeps its details at hand. */ technical?: boolean; /** The thread an action was about, when it is still there. */ threadOf?(deed: Deed): Place | undefined; target?: RefObject<HTMLDivElement | null> }

export function Deeds({ deeds, talker, technical = false, threadOf, target }: Props) {
  useLanguage()
  const [open, setOpen] = useState(false)
  const { shown, text } = unfolded(deeds)
  return (
    <div className="deeds" ref={target} role="group" aria-label={t('Actions')}>
      {text && (
        <Button
          className="deeds-more"
          kind="quiet"
          size="tiny"
          icon="chevronRight"
          label={text}
          aria-expanded={open}
          onPress={() => setOpen(!open)}
        />
      )}
      <ul>
        {(open ? deeds : shown).map((deed) => <Line key={deed.id + deed.at} deed={deed} place={threadOf?.(deed)} helper={deed.agent !== talker} technical={technical} />)}
      </ul>
    </div>
  )
}

const signs = { waiting: 'consent', failed: 'warning', refused: 'close' } as const
const clock = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function Line({ deed, place, helper, technical }: { deed: Deed; place?: Place; helper: boolean; technical: boolean }) {
  const agents = useAgents()
  const { chat, references, focused, open: openTask } = useContext(TaskReferences)
  const [open, setOpen] = useState(false)
  const work = useId()
  const { state } = deed
  const { task, program, subject, leads } = describeDeed(deed, { chat, references, about: place?.chat, nameOf: (id) => agents[id]?.name })
  const id = task && taskId(task.number)
  const go = !leads ? undefined : id ? openTask && focused !== id && ((from: HTMLElement) => openTask(id, from.closest('[id^="message-"]')?.id.slice('message-'.length))) : place?.open
  const toggle = () => setOpen(!open)
  const face: ReactNode = program !== undefined ? <AdapterIcon kind={program} />
    : place?.chat.main ? <Avatar size={24} glance="off" />
      : place ? <ThreadIcon look={place.chat} size={24} />
        : <span className="deed-tile"><Icon name={iconOf(deed)} size={14} /></span>
  return (
    <li className="deed" data-state={state} data-leads={Boolean(go)}>
      <div className="deed-line">
        <Press className="deed-row" aria-expanded={go ? undefined : open} aria-controls={!go && open ? work : undefined} onPress={({ currentTarget }) => (go ? go(currentTarget) : toggle())}>
          <span className="deed-face">
            {helper && <><Avatar agent={deed.agent} size={18} glance="off" /><span className="sr-only">{agentOf(agents, deed.agent).name}</span></>}
            {face}
          </span>
          <span className="deed-said">
            <span className="deed-name">{nameDeed(deed)}</span>
            {subject && <strong title={subject}>{subject}</strong>}
          </span>
          {state === 'done' ? <span className="sr-only">{t(deedStates.done)}</span> : (
            <span className="deed-state">
              {state === 'working' ? <Spinner /> : <Icon name={signs[state]} size={14} bold />}
              <span className={state === 'working' ? 'sr-only' : undefined}>{t(deedStates[state])}</span>
            </span>
          )}
          <Icon name="chevronRight" size={14} />
        </Press>
        {go && technical && (
          <Press className="deed-more" label={t('Technical details')} aria-expanded={open} aria-controls={open ? work : undefined} onPress={toggle}><Icon name="info" size={15} /></Press>
        )}
      </div>
      {open && <Work id={work} deed={deed} />}
    </li>
  )
}

const Work = memo(function Work({ id, deed }: { id: string; deed: Deed }) {
  const { state, detail, input, result, at, ended, cut } = deed
  const who = agentOf(useAgents(), deed.agent).name
  return (
    <div id={id} className="deed-work">
      <p>{[who, ended ? `${clock(at)} – ${clock(ended)}` : clock(at), t(deedStates[state])].join(' · ')}</p>
      {(input || detail || result) && (
        <Technical>
          <dl>
            {(input || detail) && <div><dt>{t('Input')}</dt><dd><pre tabIndex={0}>{input || detail}</pre></dd></div>}
            {result && <div><dt>{t('Result')}</dt><dd><pre tabIndex={0}>{state === 'failed' ? fromServer(result) : result}</pre></dd></div>}
          </dl>
          {cut && <p>{t('Shortened: long inputs and results are not kept whole.')}</p>}
        </Technical>
      )}
    </div>
  )
})
