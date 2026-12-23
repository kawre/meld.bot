import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef } from 'react'
import { BackHandler } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { session } from '../../connection'
import { type FlowHandle, ServersFlow } from '../../connect/Servers'
import { barGap, Page } from '../../ui/Page'

/** Lista serwerów i łączenie z nowym. Po zmianie serwera widać od razu jego agentów. */
export default function Servers() {
  const { top } = useSafeAreaInsets()
  const flow = useRef<FlowHandle>(null)
  // Przycisk wstecz na Androidzie najpierw cofa o krok w łączeniu.
  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => flow.current?.back() ?? false)
    return () => listener.remove()
  }, []))
  return (
    <Page>
      <ServersFlow
        ref={flow}
        top={top + barGap}
        onOpen={() => {
          router.navigate('/')
          void session.open()
        }}
      />
    </Page>
  )
}
