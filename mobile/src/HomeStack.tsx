import { Stack } from 'expo-router'
import { hasGlass, isIOS } from './theme'

// Od iOS 26 pasek sam jest ze szkła; wcześniej dostaje systemowe rozmycie, a treść i tak pod nim przechodzi.
const blur = isIOS && !hasGlass
  ? { headerTransparent: true, headerBlurEffect: 'systemChromeMaterialDark', headerLargeStyle: { backgroundColor: 'transparent' } } as const
  : {}
export const header = { ...blur, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' } as const

/** Górny pasek jednej z zakładek. Na iPhonie bez tytułu, bo nazwa jest już na dole ekranu. */
export function HomeStack({ title }: { title: string }) {
  return (
    <Stack screenOptions={header}>
      <Stack.Screen name="index" options={{ title, headerTitle: isIOS ? '' : undefined }} />
    </Stack>
  )
}
