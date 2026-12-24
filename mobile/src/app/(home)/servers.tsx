import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef } from 'react'
import { BackHandler } from 'react-native'
import { useConversations } from '../../chats'
import { session } from '../../connection'
import { type FlowHandle, ServersFlow } from '../../connect/Servers'
import { useInsets } from '../../ui/insets'
import { barGap, Page } from '../../ui/Page'

/** The server list and connecting to a new one. After switching servers its agents show right away. */
export default function Servers() {
  const { top } = useInsets()
  const { status } = useConversations()
  const flow = useRef<FlowHandle>(null)
  // The back button on Android first goes back a step in connecting.
  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => flow.current?.back() ?? false)
    return () => listener.remove()
  }, []))
  return (
    <Page>
      <ServersFlow
        ref={flow}
        top={top + barGap}
        onPair={status?.protected ? () => router.push({ pathname: '/settings', params: { page: 'devices' } }) : undefined}
        onOpen={() => {
          router.navigate('/')
          void session.open()
        }}
      />
    </Page>
  )
}
