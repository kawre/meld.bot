import { useEffect, useEffectEvent, useState } from 'react'
import { bodyOf } from '../../core/notices.js'
import { t, useLanguage } from '../i18n'
import type { Notice, Status } from '../types'
import type { Mirror } from './mirror'
import { noticeWords } from './notices'
import { useStored } from './useStored'

const PATIENCE = 10_000
const supported = Boolean(window.desktop?.notify) || (!window.desktop && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)

function takeChat() {
  const address = new URL(location.href)
  const chat = address.searchParams.get('chat')
  if (!chat) return null
  address.searchParams.delete('chat')
  history.replaceState(null, '', address)
  return chat
}
const first = takeChat()

const ready = () => Promise.race([
  navigator.serviceWorker.ready,
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error(t('Could not turn on notifications. Reload the page and try again.'))), PATIENCE)),
])

async function subscribe(mirror: Mirror, key: string) {
  const { pushManager } = await ready()
  const wanted = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (sign) => sign.charCodeAt(0))
  let found = await pushManager.getSubscription()
  const used = found?.options.applicationServerKey
  if (found && (!used || String(new Uint8Array(used)) !== String(wanted))) {
    await found.unsubscribe()
    found = null
  }
  const { endpoint, keys } = (found ?? await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted })).toJSON()
  await mirror.command('push-save', { kind: 'web', endpoint, ...keys, words: noticeWords() })
}

async function unsubscribe(mirror: Mirror) {
  const found = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
  if (!found) return
  await found.unsubscribe()
  void mirror.command('push-remove', { id: found.endpoint }).catch(() => {})
}

export function useNotifications(mirror: Mirror, status: Status | null, onProblem: (message: string) => void) {
  const [wanted, setWanted] = useStored('meldbot.notifications', false)
  const [chat, setChat] = useState(first)
  const [blocked, setBlocked] = useState(!window.desktop && supported && Notification.permission === 'denied')
  const language = useLanguage()
  const key = status?.locked ? undefined : status?.push
  const on = wanted && supported && !blocked

  const show = useEffectEvent((notice: Notice) =>
    window.desktop?.notify?.({ title: notice.title, body: bodyOf(notice, noticeWords()), chat: notice.chat }))
  useEffect(() => {
    if (on && window.desktop) return mirror.onNotice(show)
  }, [on, mirror])
  useEffect(() => {
    if (on && key && !window.desktop && Notification.permission === 'granted') void subscribe(mirror, key).catch(() => {})
  }, [on, key, language, mirror])

  useEffect(() => {
    if (window.desktop) return window.desktop.onOpenChat?.((id) => setChat(id ?? null))
    const listener = ({ data }: MessageEvent) => {
      if (typeof data?.openChat === 'string') setChat(data.openChat)
    }
    navigator.serviceWorker?.addEventListener('message', listener)
    return () => navigator.serviceWorker?.removeEventListener('message', listener)
  }, [])

  async function toggle(next: boolean) {
    try {
      if (window.desktop) return setWanted(next)
      if (!next) {
        setWanted(false)
        return await unsubscribe(mirror)
      }
      const permission = await Notification.requestPermission()
      setBlocked(permission === 'denied')
      if (permission !== 'granted' || !key) return
      await subscribe(mirror, key)
      setWanted(true)
    } catch (error) {
      onProblem((error as Error).message)
    }
  }

  return {
    chat,
    opened: () => setChat(null),
    pause: () => (window.desktop || !supported ? Promise.resolve() : unsubscribe(mirror).catch(() => {})),
    setting: status?.push ? {
      on,
      disabled: !supported || blocked,
      note: !window.desktop && !window.isSecureContext && status.httpsOrigin ? t('To enable notifications, open {address} and sign in again.', { address: status.httpsOrigin })
        : !supported ? t('This browser cannot show them. The address must use HTTPS, and on an iPhone the app must first be added to the Home Screen.')
        : blocked ? t('Notifications are blocked. Allow them for this page in the browser settings.')
        : t('About replies you have not seen, questions and requests that wait for you.'),
      toggle,
    } : undefined,
  }
}
