import { createContext, type ReactNode, use } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

const Top = createContext<number | null>(null)

/**
 * Odstęp od zegara wspólny dla zakładek. Na iPhonie każda mierzy go osobno, a dopóki jej nie widać, wychodzi zero,
 * więc po przełączeniu ekran rysował się pod samą krawędź i dopiero potem zjeżdżał niżej.
 */
export function SteadyTop({ children }: { children: ReactNode }) {
  const { top } = useSafeAreaInsets()
  return <Top value={top}>{children}</Top>
}

/** Jak `useSafeAreaInsets`, ale góra w zakładkach się nie zmienia. */
export function useInsets() {
  const own = useSafeAreaInsets()
  return { ...own, top: use(Top) ?? own.top }
}
