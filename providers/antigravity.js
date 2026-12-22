// Subskrypcja Google przez oficjalne, niezmodyfikowane `agy acp`. Loguje się samo `agy`;
// Meldbot nigdy nie czyta ani nie przechowuje jego tokenów (tego zabrania regulamin Google).
import path from 'node:path'
import { createAcpProvider, findCommand } from './acp.js'

/** @returns {import('../core/ports.js').Provider & {stop(): void}} */
export const createAntigravity = ({ folder, ask }) =>
  createAcpProvider({
    id: 'antigravity',
    label: 'Antigravity',
    note: 'Odpowiedzi zużywają limity Twojego konta. Przed poleceniem lub zapisem pliku agent pyta o zgodę, chyba że reguły agy na to pozwalają (domyślnie: folder tymczasowy).',
    command: findCommand('agy', [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'agy', 'bin')]),
    args: ['acp'],
    folder,
    ask,
    missing: 'Nie znaleziono Antigravity CLI (agy). Zainstaluj je z antigravity.google i uruchom Meldbota ponownie.',
    signedOut: 'Antigravity nie jest zalogowane. Uruchom w terminalu: agy login',
    planOf: (session) => session._meta?.antigravity?.tier?.name,
  })
