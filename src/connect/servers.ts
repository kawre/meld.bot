import type { LanguageChoice } from '../i18n'
import { fromServer } from '../i18n'

export type Server = {
  id: string
  /** How the server introduces itself. */
  name: string
  /** The name given by the user. */
  label?: string
  url: string
}
export type List = {
  servers: Server[]
  current: string
  /** Why the window opened by itself. */
  problem?: string
  /** The open server no longer accepts the saved code. */
  renew?: boolean
  /** Straight to adding a new one. */
  add?: boolean
  /** First run: choose where Meldbot should run. */
  setup?: boolean
}
/** The server we are connected to. */
export type Found = {
  url: string
  name: string
  /** Lets you in without a code. */
  open: boolean
  /** The code from the link. */
  code: string
}

/** Installs or updates Meldbot on the server (docker/get.sh) and shows a QR code. */
export const INSTALL = 'curl -fsSL https://github.com/kawre/meld.bot/releases/latest/download/install.sh | sudo bash'

declare global {
  interface Window {
    /** Only in the servers window (electron/servers-preload.cjs). */
    servers?: { platform: string; language?: LanguageChoice; call(name: string, value?: unknown): Promise<{ value?: unknown; error?: string }> }
  }
}

async function call<T>(name: string, body?: unknown) {
  const { value, error } = await window.servers!.call(name, body)
  if (error) throw new Error(fromServer(error))
  return value as T
}

export const listServers = () => call<List>('list')
export const checkServer = (address: string) => call<Found>('check', address)
/** Checks the code, saves the server and opens it. */
export const connectTo = (url: string, code: string) => call('connect', { url, code })
export const pickServer = (id: string) => call('pick', id)
/** Removing the open one switches the app to this computer. */
export const removeServer = (id: string) => call('remove', id)
/** An empty name brings back the server's own. */
export const labelServer = (id: string, name: string) => call('label', { id, name })
