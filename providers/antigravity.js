// Subskrypcja Google przez oficjalne, niezmodyfikowane `agy acp`. Loguje się samo `agy`;
// Meldbot nigdy nie czyta ani nie przechowuje jego tokenów (tego zabrania regulamin Google).
import { createAcpProvider } from './acp.js'
import { findCommand, localApps } from './process.js'

/** @returns {import('../core/ports.js').Provider & {stop(): void}} */
export const createAntigravity = ({ folder, ask, ...program }) =>
  createAcpProvider({
    id: 'antigravity',
    label: 'Antigravity',
    via: 'agy',
    login: 'agy login',
    install: 'https://antigravity.google/docs/getting-started/',
    note: 'Odpowiedzi zużywają limity Twojego konta. Przed poleceniem lub zapisem pliku agent pyta o zgodę, chyba że reguły agy na to pozwalają (domyślnie: folder tymczasowy).',
    command: () => findCommand('agy', [localApps('agy', 'bin')]),
    args: ['acp'],
    folder,
    ask,
    planOf: (session) => session._meta?.antigravity?.tier?.name,
    ...program,
  })
