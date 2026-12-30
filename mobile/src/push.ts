import { File, Paths } from 'expo-file-system'
import Constants from 'expo-constants'
import { isRunningInExpoGo } from 'expo'
import { fetch } from 'expo/fetch'
import { t } from '../../src/i18n'
import { command } from '../../src/lib/api'
import { noticeWords } from '../../src/lib/notices'
import { servers } from './connection'
import { createPushSync, type PushState } from './pushSync'
import type { Server } from './servers'
import { isIOS } from './theme'

const PATIENCE = 5000
const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId
export const canPush = Boolean(projectId) && !isRunningInExpoGo()

const load = () => import('expo-notifications')

const tokenOf = async () => (await (await load()).getExpoPushTokenAsync({ projectId })).data

const file = new File(Paths.document, 'push.json')
let damaged = false
function read(): PushState {
  if (!file.exists) return { on: new File(Paths.document, 'notifications.txt').exists, targets: {} }
  try {
    const saved = JSON.parse(file.textSync())
    if (typeof saved.on !== 'boolean' || !saved.targets || typeof saved.targets !== 'object') throw new Error()
    return saved
  } catch {
    damaged = true
    return { on: false, targets: {} }
  }
}

async function send(id: string, name: string, body: object) {
  const server = servers.all().find(item => item.id === id)
  if (!server || server.locked) throw new Error(t('Notification settings could not sync.'))
  await command(name, body, { origin: server.url, password: await servers.codeOf(id), fetch: fetch as unknown as typeof globalThis.fetch }, PATIENCE)
}

export const push = createPushSync(read(), state => {
  file.writeSync(JSON.stringify(state))
  damaged = false
}, {
  token: tokenOf,
  save: (id, token, all) => send(id, 'push-save', { kind: 'expo', token, place: id, words: noticeWords(), ...(all && { all }) }),
  remove: (id, token) => send(id, 'push-remove', { id: token }),
})

export function pendingMessage() {
  if (damaged) return t('Notification settings could not sync.')
  const pending = Object.values(push.read().targets).filter(target => target.pending)
  if (pending.some(target => !target.on)) return t('Notifications may still arrive. We’ll retry turning them off on reconnect.')
  if (pending.length) return t('Notifications may not arrive. We’ll retry turning them on on reconnect.')
}

let revision = 0

export async function turnOn(server: Server) {
  const attempt = ++revision
  const { AndroidImportance, requestPermissionsAsync, setNotificationChannelAsync } = await load()
  if (!isIOS) await setNotificationChannelAsync('default', { name: t('Notifications'), importance: AndroidImportance.HIGH })
  const { granted } = await requestPermissionsAsync()
  if (!granted) throw new Error(t('Notifications are blocked. Allow them for Meldbot in the phone settings.'))
  if (attempt === revision) await push.enable(server.id)
}

export async function forget(list: readonly Server[]) {
  if (!canPush) return
  revision++
  try {
    await push.forget(list.map(server => server.id))
  } catch {
    throw new Error(pendingMessage() ?? t('Notification settings could not sync.'))
  }
}

export function turnOff() {
  revision++
  return push.disable(servers.all().filter(server => !server.locked).map(server => server.id))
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
