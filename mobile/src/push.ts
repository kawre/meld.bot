import Constants from 'expo-constants'
import { isRunningInExpoGo } from 'expo'
import { fetch } from 'expo/fetch'
import { t } from '../../src/i18n'
import { command, type Connection } from '../../src/lib/api'
import { noticeWords } from '../../src/lib/notices'
import { servers } from './connection'
import { notificationsOn } from './look'
import type { Server } from './servers'
import { isIOS } from './theme'

const PATIENCE = 5000
const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId
export const canPush = Boolean(projectId) && !isRunningInExpoGo()

const load = () => import('expo-notifications')

const tokenOf = async () => (await (await load()).getExpoPushTokenAsync({ projectId })).data

export async function register(server: Server, connection: Connection) {
  await command('push-save', { kind: 'expo', token: await tokenOf(), place: server.id, words: noticeWords() }, connection)
}

export async function turnOn(server: Server, connection: Connection) {
  const { AndroidImportance, requestPermissionsAsync, setNotificationChannelAsync } = await load()
  if (!isIOS) await setNotificationChannelAsync('default', { name: t('Notifications'), importance: AndroidImportance.HIGH })
  const { granted } = await requestPermissionsAsync()
  if (!granted) throw new Error(t('Notifications are blocked. Allow them for Meldbot in the phone settings.'))
  await register(server, connection)
  notificationsOn.set(true)
}

export async function forget(list: readonly Server[]) {
  if (!canPush || !notificationsOn.read()) return
  try {
    const id = await tokenOf()
    await Promise.allSettled(list.map(async (server) =>
      command('push-remove', { id }, { origin: server.url, password: await servers.codeOf(server.id), fetch: fetch as unknown as typeof globalThis.fetch }, PATIENCE)))
  } catch {}
}

export async function turnOff() {
  await forget(servers.all())
  notificationsOn.set(false)
}

export type Tapped = { chat?: string; place?: string }

export function onTapped(listener: (tapped: Tapped) => void) {
  if (!canPush) return () => {}
  let over = false
  let leave = () => {}
  void load().then(({ addNotificationResponseReceivedListener, clearLastNotificationResponse, getLastNotificationResponse }) => {
    if (over) return
    const open = (response: ReturnType<typeof getLastNotificationResponse>) => {
      if (!response) return
      clearLastNotificationResponse()
      listener(response.notification.request.content.data as Tapped)
    }
    const subscription = addNotificationResponseReceivedListener(open)
    leave = () => subscription.remove()
    open(getLastNotificationResponse())
  })
  return () => {
    over = true
    leave()
  }
}
