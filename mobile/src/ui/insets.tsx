import { createContext, type ReactNode, use } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

const Top = createContext<number | null>(null)

/**
 * Distance from the clock shared by the tabs. On iPhone each measures it separately and gets zero until it is visible,
 * so after switching, the screen was drawn right up to the edge and only then slid lower.
 */
export function SteadyTop({ children }: { children: ReactNode }) {
  const { top } = useSafeAreaInsets()
  return <Top value={top}>{children}</Top>
}

/** Like `useSafeAreaInsets`, but the top does not change in tabs. */
export function useInsets() {
  const own = useSafeAreaInsets()
  return { ...own, top: use(Top) ?? own.top }
}
