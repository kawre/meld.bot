import { memo, type RefObject, useState } from 'react'
import { fromServer, locale, t, useLanguage } from '../i18n'
import { nameDeed } from '../lib/activity'
import { agentOf, useAgents } from '../lib/agents'
import { deedStates, foldAt, iconOf } from '../lib/deeds'
import type { Deed } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Spinner } from '../ui/Spinner'
import { Avatar } from './Agents'

type Props = { deeds: Deed[]; talker: string; target?: RefObject<HTMLDivElement | null> }

export function Deeds({ deeds, talker, target }: Props) {
  useLanguage()
  const [open, setOpen] = useState(false)
  const fold = foldAt(deeds)
  const missed = deeds.slice(0, fold).filter(({ state }) => state === 'failed' || state === 'refused').length
  const shown = open ? deeds : deeds.slice(fold)
  return (
    <div className="deeds" ref={target} role="group" aria-label={t('Actions')}>
      {fold > 0 && (
        <Button
          className="deeds-more"
          kind="quiet"
          size="tiny"
          icon="chevronRight"
          label={[t('Earlier actions: {count}', { count: fold }), missed > 0 && t('not done: {count}', { count: missed })].filter(Boolean).join(' · ')}
          aria-expanded={open}
          onPress={() => setOpen(!open)}
        />
      )}
      <ul>
        {shown.map((deed) => <Line key={deed.id + deed.at} deed={deed} helper={deed.agent !== talker} />)}
      </ul>
    </div>
  )
}

const signs = { waiting: 'consent', done: 'check', failed: 'warning', refused: 'close' } as const
const clock = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })

const Line = memo(function Line({ deed, helper }: { deed: Deed; helper: boolean }) {
  const agents = useAgents()
  const { state, detail, input, result, at, ended, cut } = deed
  const who = agentOf(agents, deed.agent).name
  const stateText = t(deedStates[state])
  return (
    <li className="deed" data-state={state}>
      <details>
        <summary>
          <span className="deed-face">
            {helper && <><Avatar agent={deed.agent} size={18} glance="off" /><span className="sr-only">{who}</span></>}
            <Icon name={iconOf(deed)} size={15} />
          </span>
          <strong>{nameDeed(deed)}</strong>
          <span className="deed-detail" title={detail}>{detail}</span>
          <span className="deed-state">
            {state === 'working' ? <Spinner /> : <Icon name={signs[state]} size={14} bold />}
            <span className={state === 'done' ? 'sr-only' : undefined}>{stateText}</span>
          </span>
          <Icon name="chevronRight" size={14} />
        </summary>
        <div className="deed-work">
          <p>{[who, ended ? `${clock(at)} – ${clock(ended)}` : clock(at), stateText].join(' · ')}</p>
          <dl>
            {(input || detail) && <div><dt>{t('Input')}</dt><dd><pre tabIndex={0}>{input || detail}</pre></dd></div>}
            {result && <div><dt>{t('Result')}</dt><dd><pre tabIndex={0}>{state === 'failed' ? fromServer(result) : result}</pre></dd></div>}
          </dl>
          {cut && <p>{t('Shortened: long inputs and results are not kept whole.')}</p>}
        </div>
      </details>
    </li>
  )
})
