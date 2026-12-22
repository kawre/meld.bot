import { PanelLeft, Share, SquarePen } from 'lucide-react'
import { useEffect, useEffectEvent, useLayoutEffect, useState } from 'react'
import { Composer } from './components/Composer'
import { MarkFilter } from './components/Mark'
import { agents, AgentPicker, Avatar, type AgentId } from './components/Agents'
import { Settings } from './components/Settings'
import { Sidebar } from './components/Sidebar'
import { Thread } from './components/Thread'
import { getStatus } from './lib/api'
import { useChats } from './lib/useChats'
import { useNarrow } from './lib/useNarrow'
import { useStored } from './lib/useStored'
import { useUpdate } from './lib/useUpdate'
import type { Chat, Status, Theme } from './types'

const systemDark = matchMedia('(prefers-color-scheme: dark)')

type Toast = { text: string; action?: string; run?(): void }

export function App({ initial }: { initial: Chat[] }) {
  const [status, setStatus] = useState<Status | null>(null)
  const [settings, setSettings] = useState(false)
  const { chats, active, busy, open, send, stop, retry, remove, restore } = useChats(initial, openSettings)
  const [sidebar, setSidebar] = useStored('meldbot.sidebar', false)
  const [theme, setTheme] = useStored<Theme>('meldbot.look', 'dark')
  const [think, setThink] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const install = useUpdate()
  const shown: Toast | null = toast ?? (install && { text: 'Jest nowa wersja', action: 'Odśwież', run: install })
  const narrow = useNarrow()
  const isBusy = active !== null && busy.includes(active.id)
  const [selected, choose] = useState<AgentId>('meldbot')
  const agent = active ? active.agent ?? 'meldbot' : selected

  useTheme(theme)
  useVisibleHeight()

  // Brak odpowiedzi serwera to nie brak konfiguracji: historia działa offline.
  function refresh() {
    void getStatus().then(setStatus, () => setStatus(null))
  }
  function openSettings() {
    refresh()
    setSettings(true)
  }
  useEffect(() => {
    refresh()
    addEventListener('online', refresh)
    return () => removeEventListener('online', refresh)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(timer)
  }, [toast])

  function go(id: string | null) {
    open(id)
    if (narrow) setSidebar(false)
  }

  async function share(chat: Chat) {
    const text = chat.messages
      .filter((message) => message.text)
      .map((message) => `${message.role === 'user' ? 'Ty' : agents[chat.agent ?? 'meldbot'].name}: ${message.text}`)
      .join('\n\n')
    try {
      if (matchMedia('(pointer: coarse)').matches && navigator.share) return await navigator.share({ title: chat.title, text })
      await navigator.clipboard.writeText(text)
      setToast({ text: 'Skopiowano rozmowę' })
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setToast({ text: 'Nie udało się udostępnić rozmowy' })
    }
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape' && sidebar && narrow) return setSidebar(false)
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
    const key = event.key.toLowerCase()
    if (key !== 'k' && key !== 'b') return
    event.preventDefault()
    if (key === 'k') go(null)
    else setSidebar(!sidebar)
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    addEventListener('keydown', listener)
    return () => removeEventListener('keydown', listener)
  }, [])

  return (
    <div className="app" data-sidebar={sidebar}>
      <MarkFilter />
      <Sidebar
        open={sidebar}
        narrow={narrow}
        chats={chats}
        activeId={active?.id}
        onToggle={setSidebar}
        onOpen={go}
        onRemove={(chat) => {
          remove(chat)
          setToast({ text: 'Usunięto rozmowę', action: 'Cofnij', run: () => restore(chat) })
        }}
        onSettings={openSettings}
      />
      <div className="scrim" onClick={() => setSidebar(false)} />

      <main className="main">
        <header className="topbar">
          {narrow && (
            <>
              <button
                className="icon outlined"
                aria-label="Historia rozmów"
                aria-expanded={sidebar}
                aria-controls="history"
                onClick={() => setSidebar(true)}
              >
                <PanelLeft size={17} />
              </button>
              {active && (
                <button className="icon outlined" aria-label="Nowa rozmowa" onClick={() => go(null)}>
                  <SquarePen size={16} />
                </button>
              )}
            </>
          )}
          {active && (
            <>
              <div className="title">
                <Avatar id={agent} size={26} />
                {agents[agent].name}
              </div>
              <button className="share" aria-label="Udostępnij" title="Udostępnij rozmowę" onClick={() => void share(active)}>
                {narrow ? <Share size={16} /> : 'Udostępnij'}
              </button>
            </>
          )}
        </header>

        {active ? (
          <Thread key={active.id} chat={active} busy={isBusy} onRetry={() => retry(think)} />
        ) : (
          <AgentPicker selected={selected} choose={choose} />
        )}
        <div className="column dock">
          <Composer
            busy={isBusy}
            think={think}
            onThink={setThink}
            onNotice={(text) => setToast({ text })}
            onSend={(text, files) => {
              if (status && !status.ready) {
                openSettings()
                return false
              }
              send(text, files, think, agent)
              return true
            }}
            onStop={() => active && stop(active.id)}
          />
        </div>
      </main>

      <div className="toast-area" role="status">
        {shown && (
          <div className="toast">
            {shown.text}
            {shown.action && (
              <button
                onClick={() => {
                  shown.run?.()
                  setToast(null)
                }}
              >
                {shown.action}
              </button>
            )}
          </div>
        )}
      </div>

      {settings && <Settings status={status} theme={theme} onTheme={setTheme} onStatus={setStatus} onClose={() => setSettings(false)} />}
    </div>
  )
}

function useTheme(theme: Theme) {
  useLayoutEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && systemDark.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#ffffff')
    }
    window.desktop?.setTheme(theme)
    apply()
    systemDark.addEventListener('change', apply)
    return () => systemDark.removeEventListener('change', apply)
  }, [theme])
}

/** iOS nie zmniejsza layoutu, gdy wysuwa się klawiatura, więc mierzymy widoczny obszar sami. */
function useVisibleHeight() {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => {
      if (viewport.scale > 1.01) return
      document.documentElement.style.setProperty('--height', `${viewport.height}px`)
      scrollTo(0, 0)
    }
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [])
}
