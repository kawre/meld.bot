export type Server = { id: string; name: string; url: string }
export type List = {
  servers: Server[]
  current: string
  /** Dlaczego okno otworzyło się samo. */
  problem?: string
  /** Otwarty serwer nie przyjmuje już zapisanego kodu. */
  renew?: boolean
  /** Od razu dodawanie nowego. */
  add?: boolean
  /** Pierwsze uruchomienie: trzeba wybrać, gdzie ma działać Meldbot. */
  setup?: boolean
}
/** Serwer, z którym jest połączenie. */
export type Found = {
  url: string
  name: string
  /** Wpuszcza bez kodu. */
  open: boolean
  /** Kod z linku. */
  code: string
}

/** Instaluje albo aktualizuje Meldbota na serwerze (docker/get.sh) i pokazuje kod QR. */
export const INSTALL = 'curl -fsSL https://github.com/kawre/meld.bot/releases/latest/download/install.sh | sudo bash'

declare global {
  interface Window {
    /** Tylko w oknie serwerów (electron/servers-preload.cjs). */
    servers?: { platform: string; call(name: string, value?: unknown): Promise<{ value?: unknown; error?: string }> }
  }
}

async function call<T>(name: string, body?: unknown) {
  const { value, error } = await window.servers!.call(name, body)
  if (error) throw new Error(error)
  return value as T
}

export const listServers = () => call<List>('list')
export const checkServer = (address: string) => call<Found>('check', address)
/** Sprawdza kod, zapisuje serwer i otwiera go. */
export const connectTo = (url: string, code: string) => call('connect', { url, code })
export const pickServer = (id: string) => call('pick', id)
export const removeServer = (id: string) => call('remove', id)
