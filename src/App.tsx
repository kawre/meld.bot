import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Aside, AsideButton } from './components/Aside'
import { SidebarResize } from './components/SidebarResize'
import { ChatSearch } from './components/ChatSearch'
import { ChatTitle } from './components/ChatTitle'
import { Consent } from './components/Consent'
import { Composer } from './components/Composer'
import { MarkFilter } from './components/Mark'
import { Avatar, Welcome } from './components/Agents'
import { AgentEditor } from './components/AgentEditor'
import { Island } from './components/Island'
import { Onboarding } from './components/Onboarding'
import { ModelInfo } from './components/ModelInfo'
import { Pairing } from './components/Pairing'
import { ServerIsland, serverName } from './components/ServerIsland'
import { ServerSettings } from './components/ServerSettings'
import { Sidebar } from './components/Sidebar'
import { Thread } from './components/Thread'
import { Titlebar } from './components/Titlebar'
import { Unlock } from './components/Unlock'
import { UserSettings } from './components/UserSettings'
import { palette } from './design/tokens'
import { type AgentId, agentOf, LEAD, syncAgents, useAgents } from './lib/agents'
import { useAccounts } from './lib/useAccounts'
import { makeLink } from '../core/link.js'
import { getPassword, saveTeam, setPassword } from './lib/api'
import type { Mirror } from './lib/mirror'
import { useChats, useLayout } from './lib/useChats'
import { usePresent } from './lib/usePresent'
import { useNarrow } from './lib/useNarrow'
import { useStored } from './lib/useStored'
import { useTrail } from './lib/useTrail'
import { useUpdate } from './lib/useUpdate'
import type { Chat, Theme } from './types'
import { Button } from './ui/Button'
import { Round } from './ui/Round'

const systemDark = matchMedia('(prefers-color-scheme: dark)')

type Toast = { text: string; action?: string; run?(): void }

export function App({ mirror }: { mirror: Mirror }) {
  const [settings, setSettings] = useState<'server' | 'user' | null>(null)
  const [pairing, setPairing] = useState(false)
  const [tuning, setTuning] = useState<{ id?: AgentId } | null>(null)
  const [welcomed, setWelcomed] = useStored('meldbot.welcomed', false)
  const [toast, setToast] = useState<Toast | null>(null)
  const onProblem = useCallback((text: string) => setToast({ text }), [])
  const { chats, active, turn, inFlight, replying, helping, asks, status, online, open, send, stop, retry, rename, remove, restore, answer } =
    useChats(mirror, { present: usePresent(), onProblem, onRefused: openServerSettings })
  const { setStatus } = mirror
  const [layout, setLayout] = useLayout(mirror, onProblem)
  const [sidebar, setSidebar] = useStored('meldbot.sidebar', false)
  const [aside, setAside] = useStored('meldbot.aside', false)
  const [searching, setSearching] = useState(false)
  const { back, forward } = useTrail(chats, active?.id ?? null, open)
  const [storedTheme, setTheme] = useStored<Theme>('meldbot.look', 'dark')
  // Aplikacja na komputer pamięta motyw sama, bo każdy serwer ma w niej osobną pamięć.
  const [desktopTheme, setDesktopTheme] = useState(window.desktop?.theme)
  const theme = desktopTheme ?? storedTheme
  const [think, setThink] = useState(false)
  const install = useUpdate()
  const shown: Toast | null = toast ?? (install && { text: 'Jest nowa wersja', action: 'Odśwież', run: install })
  const narrow = useNarrow()
  const titlebar = !narrow || window.desktop
  const showAccounts = !welcomed || tuning || online !== false
  const { accounts, check } = useAccounts(showAccounts && !status?.locked ? status : null, undefined, !!tuning)
  const agents = useAgents()
  const [picked, choose] = useState<AgentId>(LEAD)
  const selected = agents[picked] ? picked : LEAD
  const owner = (chat: Chat) => (chat.agent && agents[chat.agent] ? chat.agent : LEAD)
  const latest = new Map<AgentId, Chat>()
  for (const chat of chats) {
    const id = owner(chat)
    const previous = latest.get(id)
    if (!previous || chat.updatedAt > previous.updatedAt) latest.set(id, chat)
  }
  const agent = active ? owner(active) : selected
  const draft = useRef<(text: string) => void>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  // Inna rozmowa, która czeka na przeczytanie albo właśnie odpowiada.
  const elsewhere =
    chats.find((chat) => chat.unread && chat.id !== active?.id) ??
    chats.find((chat) => replying.includes(chat.id) && chat.id !== active?.id)

  useLayoutEffect(() => {
    if (status) syncAgents(status)
  }, [status])
  useTheme(theme)
  useVisibleHeight()

  function openServerSettings() {
    mirror.refresh()
    setSettings('server')
  }

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(timer)
  }, [toast])

  /** Bez rozmowy: czysty ekran z podanym agentem, domyślnie z szefem. */
  function go(id: string | null, who = LEAD) {
    open(id)
    choose(who)
    if (narrow) setSidebar(false)
  }

  /** W wąskim oknie panele leżą nad rozmową. */
  function closePanels() {
    setSidebar(false)
    setAside(false)
  }

  function visit(id: AgentId) {
    go(latest.get(id)?.id ?? null, id)
  }

  async function dismiss(id: AgentId) {
    try {
      setStatus(await saveTeam({ [id]: null }))
    } catch (error) {
      setToast({ text: (error as Error).message })
    }
  }

  async function share(chat: Chat) {
    const text = chat.messages
      .filter((message) => message.text && !message.step)
      .map((message) => `${message.role === 'user' ? 'Ty' : agentOf(agents, chat.agent).name}: ${message.text}`)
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
    // Esc zamyka najpierw okno nad panelem.
    if (event.key === 'Escape' && narrow && (sidebar || aside) && !document.querySelector('dialog[open]')) return closePanels()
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

  const server = serverName(status?.name)
  const closeSettings = () => setSettings(null)
  const dialog = settings === 'user' ? (
    <UserSettings
      theme={theme}
      onTheme={(next) => {
        setTheme(next)
        setDesktopTheme(undefined)
      }}
      onLock={status?.protected ? () => {
        setPassword('')
        setStatus({ ...status, ready: false, locked: true })
        closeSettings()
      } : undefined}
      onClose={closeSettings}
    />
  ) : settings && (
    <ServerSettings
      name={server}
      status={status}
      online={online !== false}
      onStatus={setStatus}
      onAccounts={() => {
        closeSettings()
        setWelcomed(false)
      }}
      onPair={() => {
        closeSettings()
        setPairing(true)
      }}
      onAgent={(id) => {
        closeSettings()
        setTuning({ id })
      }}
      onClose={closeSettings}
    />
  )

  if (status?.locked) {
    return (
      <div className="app">
        {window.desktop && <div className="titlebar" />}
        <Unlock onStatus={setStatus} />
      </div>
    )
  }

  // Konta podłącza się tylko tam, gdzie ustawienia są w aplikacji. Zanim przyjdzie status, zgadujemy po oknie.
  if (!welcomed && (status ? status.editable && status.providers.some(({ login }) => login) : window.desktop)) {
    return (
      <div className="app">
        {window.desktop && <div className="titlebar" />}
        <Onboarding
          accounts={accounts}
          check={check}
          status={status}
          onStatus={setStatus}
          onDone={() => setWelcomed(true)}
        />
      </div>
    )
  }

  return (
    <div className="app" data-sidebar={sidebar} data-aside={aside}>
      <MarkFilter />
      {titlebar && (
        <Titlebar
          accounts={online === false ? [] : accounts}
          narrow={narrow}
          sidebar={sidebar}
          onSidebar={setSidebar}
          onSearch={() => setSearching(true)}
          back={back}
          forward={forward}
        >
          {active && (
            <ChatTitle
              key={active.id}
              title={active.title}
              onRename={(title) => rename(active.id, title)}
              onShare={() => void share(active)}
              onRemove={() => {
                remove(active)
                setToast({ text: 'Usunięto rozmowę', action: 'Cofnij', run: () => restore(active) })
              }}
            />
          )}
        </Titlebar>
      )}

      <div className="body">
        <Sidebar
          open={sidebar}
          onSearch={() => setSearching(true)}
          narrow={narrow}
          chats={chats}
          latest={latest}
          agent={agent}
          layout={layout}
          onLayout={setLayout}
          busy={inFlight}
          helping={helping}
          onToggle={setSidebar}
          onAgent={visit}
          onNew={(id) => go(null, id)}
          onCreate={status?.editable ? () => setTuning({}) : undefined}
          onEdit={status?.editable ? (id) => setTuning({ id }) : undefined}
          onDelete={status?.editable ? (id) => void dismiss(id) : undefined}
          foot={<ServerIsland name={server} online={online !== false} onServer={openServerSettings} onUser={() => setSettings('user')} />}
        />
        {sidebar && !narrow && <SidebarResize />}
        <div className="scrim" onClick={closePanels} />

        <main className="main">
          <header className="topbar">
            {narrow && (
              <>
                <Round
                  kind="floating"
                  size="large"
                  icon="panel"
                  label="Panel agentów"
                  aria-expanded={sidebar}
                  aria-controls="history"
                  onPress={() => setSidebar(true)}
                />
                {active && <Round kind="floating" size="large" icon="newChat" label="Nowa rozmowa" onPress={() => go(null, agent)} />}
              </>
            )}
            <Island key={active?.id ?? agent} agent={agent} status={status} onSettings={() => setTuning({ id: agent })} />
            {/* W przeglądarce na telefonie nie ma górnego paska z menu rozmowy. */}
            <div className="topbar-end">
              {active && !titlebar && <Round kind="floating" size="large" icon="share" label="Udostępnij" onPress={() => void share(active)} />}
              <AsideButton open={aside} onPress={() => setAside(!aside)} />
            </div>
          </header>

          {active ? (
            <Thread key={active.id} chat={active} turn={turn} onRetry={() => retry(think)} />
          ) : (
            <Welcome agent={agent} insert={(text) => draft.current?.(text)} />
          )}
          <div className="column dock">
            <Consent asks={asks} safe={status?.safe ?? false} onAnswer={answer} />
            {elsewhere && (
              <Button
                className="elsewhere"
                kind="raised"
                size="tiny"
                lead={<Avatar size={20} agent={elsewhere.agent} busy={!elsewhere.unread} />}
                label={elsewhere.title}
                trail={<small>{elsewhere.unread ? 'nowa odpowiedź' : 'pisze…'}</small>}
                onPress={() => go(elsewhere.id)}
              />
            )}
            <Composer
              busy={Boolean(turn)}
              input={input}
              insertRef={draft}
              agent={agent}
              think={think}
              onThink={setThink}
              onNotice={(text) => setToast({ text })}
              onSend={(text, files) => {
                if (status && !(status.agents[agent] ?? status).ready) {
                  openServerSettings()
                  return false
                }
                send(text, files, think, agent)
                return true
              }}
              onStop={() => active && stop(active.id)}
            />
            <ModelInfo job={status?.agents[agent]} accounts={accounts} messages={active?.messages} />
          </div>
        </main>
        <Aside open={aside} narrow={narrow} onClose={closePanels} />
      </div>

      <div className="toast-area" role="status">
        {shown && (
          <div className="toast">
            {shown.text}
            {shown.action && (
              <Button
                kind="link"
                label={shown.action}
                onPress={() => {
                  shown.run?.()
                  setToast(null)
                }}
              />
            )}
          </div>
        )}
      </div>

      {dialog}
      {pairing && <Pairing link={makeLink(location.origin, getPassword())} code={getPassword()} onClose={() => setPairing(false)} />}
      {searching && (
        <ChatSearch
          chats={chats}
          activeId={active?.id}
          busy={replying}
          onOpen={go}
          onRemove={remove}
          onRestore={restore}
          onClose={() => setSearching(false)}
        />
      )}
      {tuning && status && (
        <AgentEditor
          accounts={accounts}
          agent={tuning.id}
          status={status}
          onStatus={setStatus}
          onCreated={(id) => go(null, id)}
          onClose={() => setTuning(null)}
        />
      )}
    </div>
  )
}

function useTheme(theme: Theme) {
  useLayoutEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && systemDark.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette[dark ? 'dark' : 'light'].rail)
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
