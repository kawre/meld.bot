/**
 * The app always opens in the chat with the lead, with the list waiting underneath.
 * The pairing code from the link is read by connection.ts.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  return initial ? '/chat' : path
}
