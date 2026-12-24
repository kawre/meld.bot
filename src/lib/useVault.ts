import { useEffect, useState } from 'react'
import type { Text } from '../i18n/index.ts'
import type { Status, Token, Tokens } from '../types.ts'
import { type Connection, getTokens, resetTokens, saveToken } from './api.ts'

type Place = NonNullable<Status['vault']>

/** Who can get to the tokens. */
export const vaultText: Record<Place, Text> = {
  off: 'This server has no safe place for tokens. They work in the desktop app and on a server installed with the install command.',
  apart: 'Agents use tokens without seeing them: the vault, which they cannot get into, adds a token to a request itself.',
  here: 'Agents use tokens without seeing them. On this computer, though, they work as you, so a command you allow could get to the tokens.',
}

/** A token as it stands in the form. `hosts` is a list in one text. */
export type TokenDraft = Pick<Token, 'name' | 'about' | 'header' | 'reveal' | 'agents'> & { id?: string; hosts: string; value: string }

/** @param known ids of agents that exist; the others drop out */
export const sendToken = ({ value, hosts, agents, ...rest }: TokenDraft, rev: number, known: (id: string) => boolean, to?: Connection) =>
  saveToken({
    ...rest,
    rev,
    hosts: hosts.split(/[\s,]+/).filter(Boolean),
    agents: agents.filter(known),
    ...(value.trim() && { value: value.trim() }),
  }, to)

/** The tokens in the vault, without their texts. */
export function useVault({ place, online }: { place: Place; online: boolean }, to?: Connection) {
  const [vault, setVault] = useState<Tokens | null>(null)
  const [error, setError] = useState('')
  const off = place === 'off'
  const show = (work: Promise<Tokens>) =>
    work.then((next) => {
      setVault(next)
      setError('')
    }, (reason: Error) => setError(reason.message))
  useEffect(() => {
    if (online && !off) void show(getTokens(to))
  }, [online, off, to])
  return { vault, setVault, error, loading: online && !off && !vault && !error, reset: () => show(resetTokens(to)) }
}
