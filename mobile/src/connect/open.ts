export type Reason = {
  /** Address of the open server that no longer accepts the saved code. */
  renew?: string
}

let show: (reason: Reason) => void = () => {}

/** Opens the "Servers" sheet from anywhere; ServersHost draws it. */
export const openServers = (reason: Reason = {}) => show(reason)

export function onOpenServers(listener: typeof show) {
  show = listener
  return () => {
    if (show === listener) show = () => {}
  }
}
