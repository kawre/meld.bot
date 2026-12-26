import { type RefObject, useId, useLayoutEffect, useRef } from 'react'
import { LIMITS } from '../../core/choice.js'
import { fromServer, t } from '../i18n'
import { type Choose, useChoice } from '../lib/useChoice'
import type { Choice as Asked } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Spinner } from '../ui/Spinner'

type Props = { choice: Asked; target?: RefObject<HTMLDivElement | null>; onChoose?: Choose }

const heads = {
  waiting: 'Question for you', sending: 'Sending', failed: 'Question for you', answered: 'Answered', closed: 'No longer open',
} as const

export function Choice({ choice, target, onChoose }: Props) {
  const { question, kind, options } = choice
  const { state, usable, other, setOther, problem, isPicked, said, filled, pick, confirm, retry } = useChoice(choice, onChoose)
  const id = useId()
  const card = useRef<HTMLDivElement>(null)
  const used = useRef(false)
  const many = kind === 'many'
  const over = state === 'answered' || state === 'closed'

  useLayoutEffect(() => {
    if (!over || !used.current) return
    used.current = false
    if (document.activeElement === document.body) card.current?.querySelector<HTMLElement>('.choice-card')?.focus({ preventScroll: true })
  }, [over])

  const text = ({ label, description, recommended }: Asked['options'][number]) => (
    <span className="choice-text">
      <span className="choice-label">
        {label}
        {recommended && !over && <small className="choice-tip">{t('Recommended')}</small>}
      </span>
      {description && <small>{description}</small>}
    </span>
  )

  return (
    <div className="choice" ref={(element) => {
      card.current = element
      if (target) target.current = element
    }}>
      <div className="choice-card" role="group" tabIndex={-1} aria-labelledby={`${id}-head ${id}-question`} data-state={state} data-kind={kind} onClickCapture={() => { used.current = true }}>
        <small className="choice-head" id={`${id}-head`}>
          <Icon name={state === 'answered' ? 'check' : 'question'} size={14} bold />
          {t(heads[state])}
          {many && !over && ` · ${t('pick any number')}`}
        </small>
        <p id={`${id}-question`}>{question}</p>
        {over ? (
          <ul className="choice-options">
            {options.map((option, index) => (
              <li key={index} className="choice-option" data-picked={isPicked(index) || undefined}>
                <span className="choice-mark">{isPicked(index) && <Icon name="check" size={14} bold label={t('Your answer')} />}</span>
                {text(option)}
              </li>
            ))}
            {said && (
              <li className="choice-option" data-picked>
                <span className="choice-mark"><Icon name="check" size={14} bold label={t('Your answer')} /></span>
                <span className="choice-text">{said}</span>
              </li>
            )}
          </ul>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (filled) confirm()
            }}
          >
            <div className="choice-options">
              {options.map((option, index) => {
                const picked = isPicked(index)
                return (
                  <Press
                    key={index}
                    className="choice-option"
                    data-picked={picked || undefined}
                    aria-disabled={!usable || undefined}
                    {...(many && { role: 'checkbox', 'aria-checked': picked })}
                    onPress={() => pick(index)}
                  >
                    {(many || kind === 'one') && <span className="choice-mark" data-box={many || undefined}>{many ? picked && <Icon name="check" size={14} bold /> : picked && state === 'sending' ? <Spinner /> : <Icon name="chevronRight" size={14} bold />}</span>}
                    {text(option)}
                  </Press>
                )
              })}
            </div>
            {(many || choice.other) && (
              <div className="choice-foot">
                {choice.other && (
                  <Field
                    label={t('Something else')}
                    placeholder={t('Something else')}
                    value={other}
                    maxLength={LIMITS.other}
                    readOnly={!usable}
                    autoComplete="off"
                    onChange={({ target }) => setOther(target.value)}
                  />
                )}
                {(many || filled) && <Button submit kind={many ? 'strong' : 'soft'} label={t(many ? 'Confirm' : 'Send')} disabled={!filled} aria-disabled={!usable || undefined} />}
              </div>
            )}
          </form>
        )}
        <span className="sr-only" role="status">{state === 'sending' ? t('Sending') : ''}</span>
        {state === 'failed' && (
          <div className="choice-problem">
            <p role="alert">{fromServer(problem)}</p>
            <Button kind="soft" size="small" icon="retry" label={t('Retry')} onPress={retry} />
          </div>
        )}
        {state === 'closed' && <small>{t('The chat went on without an answer here.')}</small>}
      </div>
    </div>
  )
}
