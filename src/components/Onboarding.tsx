import { type CSSProperties, useState } from 'react'
import { t } from '../i18n'
import { LEAD, useAgent } from '../lib/agents'
import { saveTeam } from '../lib/api'
import type { Account } from '../lib/useAccounts'
import type { Assignment, Status } from '../types'
import { Button } from '../ui/Button'
import { AccountRow } from './Accounts'
import { Avatar } from './Agents'

type Props = {
  accounts: Account[]
  check(id: string): void
  status: Status | null
  onStatus(status: Status): void
  onDone(): void
}

/** The welcome screen: connecting accounts. */
export function Onboarding({ status, accounts, check, onStatus, onDone }: Props) {
  const [error, setError] = useState('')
  const connected = accounts.filter(({ details }) => details)

  /** Distributes the connected accounts in turn among agents nobody has picked anything for yet. */
  async function next() {
    const free = Object.keys(status!.agents).filter((id) => !status!.agents[id].assigned)
    const team = free.map((id, index): [string, Assignment] => {
      const { provider, details } = connected[index % connected.length]
      return [id, { provider: provider.id, model: details!.fields.model?.value ?? '', rev: status!.agents[id].rev }]
    })
    setError('')
    try {
      if (team.length > 0) onStatus(await saveTeam(Object.fromEntries(team)))
      onDone()
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <main className="onboarding" style={{ '--tint': useAgent(LEAD).color } as CSSProperties}>
      <div className="onboarding-column">
        <Avatar size={168} plush />
        <h1>{t("Hi, I'm Meld Bot")}</h1>
        <p>{t("Connect the subscriptions you already have. Passwords and sign-in stay in the providers' programs.")}</p>
        <ul className="accounts" aria-label={t('Subscriptions')}>
          {accounts.map((account) => (
            <AccountRow key={account.provider.id} {...account} onCheck={() => check(account.provider.id)} />
          ))}
        </ul>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button label={t('Get started')} disabled={connected.length === 0} onPress={() => void next()} />
        <div className="onboarding-more">
          <Button kind="quiet" size="small" label={t('Skip for now')} onPress={onDone} />
        </div>
      </div>
    </main>
  )
}
