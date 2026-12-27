import { useFocusEffect } from 'expo-router'
import { NativeTabs } from 'expo-router/native-tabs'
import { useCallback, useSyncExternalStore } from 'react'
import { t } from '../../../../src/i18n'
import { unledAsks } from '../../../../src/lib/asks'
import { useConversations } from '../../chats'
import { colors } from '../../theme'
import { SteadyTop } from '../../ui/insets'
import { useConsent } from '../../useConsent'

const { Trigger } = NativeTabs

/** The system bar at the bottom, made of glass since iOS 26. A chat opens above it, so it is not there. */
export default function Home() {
  const { open, mirror, status, answer } = useConversations()
  const { asks, jobs, workflows } = useSyncExternalStore(mirror.subscribe, mirror.read)
  useConsent(unledAsks(asks, jobs, workflows), status?.safe ?? false, answer)
  // No chat is open here, so a reply arriving now will be unread.
  useFocusEffect(useCallback(() => open(null), []))
  return (
    <SteadyTop>
      <NativeTabs
        tintColor={colors.tint}
        iconColor={{ default: colors.muted, selected: colors.tint }}
        labelStyle={{ default: { color: colors.muted }, selected: { color: colors.tint } }}
        backgroundColor={colors.raised}
        indicatorColor={colors.fill}
        labelVisibilityMode="labeled"
      >
        {/* The icons are from Lucide, as on the computer. */}
        <Trigger name="index">
          <Trigger.Icon src={require('../../../assets/tabs/agents.png')} renderingMode="template" />
          <Trigger.Label>{t('Agents')}</Trigger.Label>
        </Trigger>
        <Trigger name="chats">
          <Trigger.Icon src={require('../../../assets/tabs/chats.png')} renderingMode="template" />
          <Trigger.Label>{t('Chats')}</Trigger.Label>
        </Trigger>
        <Trigger name="servers">
          <Trigger.Icon src={require('../../../assets/tabs/servers.png')} renderingMode="template" />
          <Trigger.Label>{t('Servers')}</Trigger.Label>
        </Trigger>
      </NativeTabs>
    </SteadyTop>
  )
}
