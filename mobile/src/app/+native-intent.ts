/**
 * Aplikacja zawsze otwiera się w rozmowie z szefem, a lista czeka pod spodem.
 * Kod parowania z linku odczytuje connection.ts.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  return initial ? '/chat' : path
}
