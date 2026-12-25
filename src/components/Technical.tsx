import type { ReactNode } from 'react'
import { t } from '../i18n'
import { plainProblem } from '../lib/technical'
import { Icon } from '../ui/Icon'

export function Technical({ children }: { children: ReactNode }) {
  return (
    <details className="technical">
      <summary><Icon name="chevronRight" size={13} />{t('Technical details')}</summary>
      {children}
    </details>
  )
}

export function Trouble({ problem }: { problem: string }) {
  const { text, technical } = plainProblem(problem)
  return (
    <>
      <p className="error" role="alert">{text}</p>
      {technical && <Technical><pre tabIndex={0}>{technical}</pre></Technical>}
    </>
  )
}
