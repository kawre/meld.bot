export type Reason = {
  /** Adres otwartego serwera, który nie przyjmuje już zapisanego kodu. */
  renew?: string
}

let show: (reason: Reason) => void = () => {}

/** Otwiera arkusz „Serwery” z dowolnego miejsca; rysuje go ServersHost. */
export const openServers = (reason: Reason = {}) => show(reason)

export function onOpenServers(listener: typeof show) {
  show = listener
  return () => {
    if (show === listener) show = () => {}
  }
}
