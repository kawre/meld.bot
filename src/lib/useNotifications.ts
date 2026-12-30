import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { bodyOf } from '../../core/notices.js'
import { t, useLanguage } from '../i18n'
import type { Notice, Status } from '../types'
import type { Mirror } from './mirror'
import { noticeWords } from './notices'
import { notificationIcon } from '../skin'
import { browserPush } from './browserPush'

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

async function subscribe(mirror: Mirror, key: string, all: boolean) {
  const { pushManager } = await ready()
  const wanted = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (sign) => sign.charCodeAt(0))
  let found = await pushManager.getSubscription()
  const used = found?.options.applicationServerKey
  if (found && (!used || String(new Uint8Array(used)) !== String(wanted))) {
    await found.unsubscribe()
    found = null
  }
  const { endpoint, keys } = (found ?? await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted })).toJSON()
  await mirror.command('push-save', { kind: 'web', endpoint, ...keys, words: noticeWords(), ...(all && { all }) })
}

export function useNotifications(mirror: Mirror, status: Status | null, online: boolean | null, onProblem: (message: string) => void) {
  const push = useMemo(() => {
    const made = browserPush({
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: key => localStorage.removeItem(key),
  }, {
    subscribe: key => subscribe(mirror, key, made.all()),
    subscription: async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(),
    remove: async id => { await mirror.command('push-remove', { id }) },
    })
    return made
  }, [mirror])
  const [wanted, setWanted] = useState(() => {
    try { return push.wanted() } catch { return false }
  })
  const [all, setAll] = useState(() => {
    try { return push.all() } catch { return false }
  })
  const [problem, setProblem] = useState<string>()
  const revision = useRef(0)
  const [chat, setChat] = useState(first)
  const [blocked, setBlocked] = useState(!window.desktop && supported && Notification.permission === 'denied')
  const language = useLanguage()
  const key = status?.locked ? undefined : status?.push
  const on = wanted && supported && !blocked

  const show = useEffectEvent(async (notice: Notice) =>
    (all || !notice.quiet) && window.desktop?.notify?.({ title: notice.title, body: bodyOf(notice, noticeWords()), chat: notice.chat, again: notice.again, icon: await notificationIcon(notice.face) }))
  useEffect(() => {
    if (on && window.desktop) return mirror.onNotice(show)
  }, [on, mirror])
  const sync = useEffectEvent(async () => {
    const attempt = revision.current
    try {
      await push.sync(on && Notification.permission === 'granted' ? key : undefined)
      if (attempt === revision.current) setProblem(undefined)
    } catch {
      if (attempt !== revision.current) return
      const message = on ? t('Notifications may not arrive. We’ll retry turning them on on reconnect.')
        : t('Notifications may still arrive. We’ll retry turning them off on reconnect.')
      setProblem(message)
      onProblem(message)
    }
  })
  useEffect(() => {
    if (supported && !window.desktop && key) void sync()
  }, [on, all, key, language, mirror, online])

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
      const attempt = ++revision.current
      if (next && !window.desktop) {
        const permission = await Notification.requestPermission()
        if (attempt !== revision.current) return
        setBlocked(permission === 'denied')
        if (permission !== 'granted' || !key) return
      }
      push.set(next, Boolean(window.desktop))
      setWanted(next)
    } catch (error) {
      onProblem((error as Error).message)
    }
  }

  function choose(next: boolean) {
    try {
      revision.current++
      push.setAll(next)
      setAll(next)
    } catch (error) {
      onProblem((error as Error).message)
    }
  }

  return {
    chat,
    opened: () => setChat(null),
    pause: async () => {
      revision.current++
      if (window.desktop || !supported) return
      try { await push.pause() } catch { onProblem(t('Notification settings could not sync.')) }
    },
    setting: status?.push ? {
      on,
      disabled: !supported || blocked,
      note: problem ?? (!window.desktop && !window.isSecureContext && status.httpsOrigin ? t('To enable notifications, open {address} and sign in again.', { address: status.httpsOrigin })
        : !supported ? t('This browser cannot show them. The address must use HTTPS, and on an iPhone the app must first be added to the Home Screen.')
        : blocked ? t('Notifications are blocked. Allow them for this page in the browser settings.')
        : t('About replies you have not seen, questions and requests that wait for you.')),
      toggle,
      ...(status.pushLevels && on && { all, choose }),
    } : undefined,
  }
}
