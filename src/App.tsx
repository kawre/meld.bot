import { type ComponentProps, lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { AccessMode } from './components/AccessMode'
import { Background } from './components/Background'
import { Aside, AsideButton, AsideTabs, type PanelView } from './components/Aside'
import { applySidebarWidth, PanelResize } from './components/PanelResize'
import { ChatSearch } from './components/ChatSearch'
import { ChatTasks, TaskBar } from './components/ChatTasks'
import { Actions, ChatTitle } from './components/ChatTitle'
import type { MenuItem } from './components/ContextMenu'
import { type BotPage, BotSettings } from './components/BotSettings'
import { Connections } from './components/Connections'
import { Consent } from './components/Consent'
import { Composer } from './components/Composer'
import { MarkFilter } from './components/Mark'
import { AgentFiles } from './components/AgentFiles'
import { Browser } from './components/Browser'
import { DesktopButton } from './components/Desktop'
import { Island } from './components/Island'
import { LiveAvatar } from './components/LiveAvatar'
import { ModelInfo } from './components/ModelInfo'
import { Origin } from './components/Origin'
import { Pairing } from './components/Pairing'
import { PendingChoice } from './components/PendingChoice'
import { Renamed } from './components/Renamed'
import { ServerIsland } from './components/ServerIsland'
import { ServerSettings, type SettingsPage } from './components/ServerSettings'
import { Sidebar } from './components/Sidebar'
import { Splash } from './components/Splash'
import { ServerVoice } from './components/ReadButton'
import { reader } from './lib/speech'
import { ShowTechnical, Thread } from './components/Thread'
import { ServerNotice } from './components/Update'
import { Titlebar, type View } from './components/Titlebar'
import { NewThread, Starters, Welcome } from './components/Welcome'
import { ThreadEditor } from './components/ThreadEditor'
import { ThreadIcon } from './components/ThreadIcon'
import { LeftFacts, ThreadNotes } from './components/ThreadNotes'
import { ThreadPlace } from './components/ThreadPlace'
import { Unlock } from './components/Unlock'
import { UserSettings } from './components/UserSettings'
import { palette } from './design/tokens'
import { fromServer, t, useLanguage } from './i18n'
import { statusOf } from './lib/activity'
import { chatOf } from './lib/deeds'
import { agentOf, LEAD, syncAgents, useAgents } from './lib/agents'
import { type Focus, useChatTasks } from './lib/chatTasks'
import { TaskReferences } from './lib/taskReferences'
import { useAccounts } from './lib/useAccounts'
import { getMemory, saveAgents, setPassword } from './lib/api'
import type { Mirror } from './lib/mirror'
import { flowAsks, waitingElsewhere } from './lib/asks'
import { isNotice } from './lib/background'
import { factsOnlyFrom } from './lib/facts'
import { jobIn } from './lib/models'
import { elsewhereOf } from './lib/server'
import { isNewServer, shareAccounts } from './lib/setup'
import { markOf } from './lib/marks'
import { hasOutcome, nameOf, quoteOf } from './lib/threads'
import { useChats } from './lib/useChats'
import { usePresent } from './lib/usePresent'
import { useNarrow } from './lib/useNarrow'
import { useNotifications } from './lib/useNotifications'
import { useServers } from './lib/useServers'
import { useStored } from './lib/useStored'
import { useUnsaved } from './lib/unsaved'
import { useTrail } from './lib/useTrail'
import { useUpdate } from './lib/useUpdate'
import { useUpdateOffer } from './lib/useUpdateOffer'
import type { Goal } from './lib/pending'
import type { Chat, Message, Theme } from './types'
import { Button } from './ui/Button'
import { Icon } from './ui/Icon'
import { Round } from './ui/Round'
import { Spinner } from './ui/Spinner'

/** Loaded only after the chat, so that the chat starts as fast as without it. */
let readyWorkflows: typeof import('./components/workflow/Workflows')['default'] | undefined
const loadWorkflows = async () => {
  const module = await import('./components/workflow/Workflows')
  readyWorkflows = module.default
  return module
}
const LazyWorkflows = lazy(loadWorkflows)

function Workflows(props: ComponentProps<typeof LazyWorkflows>) {
  const [Page] = useState(() => readyWorkflows ?? LazyWorkflows)
  return (
    <Suspense fallback={<main className="main"><div className="loading" data-now><Spinner size="large" label={t('Loading…')} /></div></main>}>
      <Page {...props} />
    </Suspense>
  )
}

const systemDark = matchMedia('(prefers-color-scheme: dark)')
const SPLASH_LIMIT = 10_000
const narrowNow = () => matchMedia('(max-width: 760px)').matches

type Toast = { text: string; action?: string; run?(): void; also?: { action: string; run(): void } }

export function App({ mirror }: { mirror: Mirror }) {
  useLanguage()
  const [settings, setSettings] = useState<SettingsPage | 'user' | null>(null)
  const [pairing, setPairing] = useState(false)
  /** The message found in the search, in the chat opened from it. */
  const [goal, setGoal] = useState<Goal>()
  const aim = (id?: string) => setGoal(id ? { id } : undefined)
  const [focus, setFocus] = useState<Focus | null>(null)
  /** The window with what concerns the agent. */
  const [tuning, setTuning] = useState<BotPage | null>(null)
  /** The thread whose name, look and purpose are being changed. */
  const [shaping, setShaping] = useState<string | null>(null)
  const [noting, setNoting] = useState<string | null>(null)
  /** The thread that is being moved in the tree. */
  const [placing, setPlacing] = useState<string | null>(null)
  const [leaving, setLeaving] = useState<{ chat: string; title: string } | null>(null)
  const [welcomed, setWelcomed] = useStored('meldbot.welcomed', false)
  const [setup, setSetup] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const onProblem = useCallback((text: string) => setToast({ text }), [])
  useEffect(() => reader.subscribe(() => {
    const now = reader.read()
    if (now?.state === 'failed') onProblem(now.problem)
  }), [onProblem])
  /** Active top-level pane, and the open workflow id when inside Workflows ('' shows the list). */
  const [view, setView] = useState<View>('chats')
  const { chats, main, active, origin, look, setLook, create, blocked, line, turn, inFlight, replying, reporting, asks, status, online, loaded, open, send, stop, retry, rename, keepName, changeThread, canNest, nest, arrange, remove, restore, archive, startFresh, report, answer, edit, branch, continuesInCopy, loadPicture, answerChoice, canEdit, react, canReact, access, setAccess, canSetAccess, job: picked, setJob, canSetJob } =
    useChats(mirror, { present: usePresent() && view === 'chats' && !focus, onProblem, onRefused: () => openServerSettings('accounts') })
  const { setStatus } = mirror
  const { servers, name: server, label: serverLabel } = useServers(status?.name)
  const notifications = useNotifications(mirror, status, online, onProblem)
  const [sidebar, setSidebar] = useStored('meldbot.threads', !narrowNow())
  const [sidebarAnim, setSidebarAnim] = useState(false)
  const [aside, setAside] = useStored('meldbot.aside', false)
  const [panel, setPanel] = useStored<PanelView>('meldbot.panel', 'browser')
  const panels: PanelView[] = [...(status?.adapters || status?.workflows ? ['tasks' as const] : []), ...(status?.browser ? ['browser' as const] : []), ...(status?.files ? ['files' as const] : [])]
  const panelShown = panels.includes(panel) ? panel : panels.find((one) => one !== 'tasks') ?? panels[0]
  const [searching, setSearching] = useState(false)
  const { back, forward } = useTrail(chats, active?.id ?? null, open)
  const [technical, setTechnical] = useStored('meldbot.technical', false)
  const [storedTheme, setTheme] = useStored<Theme>('meldbot.look', 'dark')
  // The desktop app remembers the theme itself, because each server has separate storage in it.
  const [desktopTheme, setDesktopTheme] = useState(window.desktop?.theme)
  const theme = desktopTheme ?? storedTheme
  const [think, setThink] = useState(false)
  const install = useUpdate(online ? status?.build : undefined, () => onProblem(t('Finish your edits or clear your draft before refreshing.')))
  const shown: Toast | null = toast ?? (install && { text: t('A new version is available'), action: t('Refresh'), run: install })
  const narrow = useNarrow()
  const titlebar = !narrow || window.desktop
  const { workflows, runs, jobs, asks: everyAsk, chats: everyChat, turns, tasks, references, edits, schedules, unsent } = useSyncExternalStore(mirror.subscribe, mirror.read, mirror.read)
  useUnsaved(tuning !== null || unsent.some(({ error }) => !error))
  const [flowId, setFlowId] = useState('')
  const flow = view === 'workflows' ? workflows.find(({ id }) => id === flowId) : undefined
  const hasWorkflows = !status || Boolean(status.workflows)
  const hasConnections = !status || Boolean(status.editable && (status.apps || status.adapters))
  const [flowChat, setFlowChat] = useStored('meldbot.boardChat', true)
  const [flowTalk, setFlowTalk] = useState(false)
  const known = loaded || online === false
  const showAccounts = tuning || online !== false
  const { accounts, check } = useAccounts(showAccounts && !status?.locked ? status : null, undefined, !!tuning || (!!settings && settings !== 'user'))
  const agents = useAgents()
  const { job, own } = jobIn(status, picked)
  if (focus && focus.chat !== active?.id) setFocus(null)
  const { list: chatTasks, focused, messages: focusedMessages } = useChatTasks({ workflows, runs, jobs, turns, tasks, references }, active, turn, focus?.id, aside && panelShown === 'tasks')
  if (focus && !focused) setFocus(null)
  const activeId = active?.id
  const openTask = useCallback((id: string, from?: string) => {
    if (activeId) setFocus({ chat: activeId, id, from })
  }, [activeId])
  const mentionable = useMemo(() => ({ chat: activeId ?? '', references, focused: focused?.id, open: openTask }), [activeId, references, focused?.id, openTask])
  function openSearch() {
    setGoal(undefined)
    setSearching(true)
  }
  function closeTask(from?: string) {
    aim(from)
    setFocus(null)
  }
  /** Nothing has been said yet, in the main chat or in a new thread. */
  const first = known && !turn && !active?.messages.length
  const side = active && !active.main ? active : undefined
  const backToMain = side && main ? () => go(main.id) : undefined
  const shaped = shaping === null ? undefined : chats.find(({ id }) => id === shaping)
  const placed = placing === null ? undefined : chats.find(({ id }) => id === placing)
  const opener = origin && chats.find(({ id, main }) => id === origin.chat && !main)
  const noted = noting === null ? undefined : chats.find(({ id }) => id === noting)
  const source = side?.origin && chats.find(({ id }) => id === side.origin!.chat)

  // The app opens where the user left off.
  const [last, setLast] = useStored<string | null>('meldbot.openChat', null)
  const [begun, setBegun] = useState(false)
  if (!begun && loaded) {
    setBegun(true)
    const resumed = chats.find(({ id }) => id === last) ?? main
    if (!active && resumed) open(resumed.id)
  }
  useEffect(() => {
    if (begun) setLast(active?.id ?? null)
  }, [begun, active?.id])
  useEffect(() => {
    if (!begun) return
    const timer = setTimeout(() => void loadWorkflows().catch(() => {}), 1000)
    return () => clearTimeout(timer)
  }, [begun])
  const draft = useRef<(text: string) => void>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  const [covered, setCovered] = useState(true)
  if (covered && (online !== null || status?.locked)) setCovered(false)
  useEffect(() => {
    const timer = setTimeout(() => setCovered(false), SPLASH_LIMIT)
    return () => clearTimeout(timer)
  }, [])
  useEffect(() => {
    if (!covered && !matchMedia('(pointer: coarse)').matches && !document.querySelector('dialog[open]')) input.current?.focus()
  }, [covered])

  // Another chat that is waiting to be read or is replying right now.
  const waiting = waitingElsewhere(everyAsk, asks, chats, workflows)
  const elsewhere = waiting?.chat ?? elsewhereOf(chats, replying, active?.id)
  const oldestAsk = everyAsk[0]?.id
  useEffect(() => {
    if (oldestAsk) window.desktop?.callUser?.()
  }, [oldestAsk])

  useLayoutEffect(() => {
    if (status) syncAgents(status)
  }, [status])
  useTheme(theme)
  useVisibleHeight()
  const updates = useUpdateOffer(online === true && Boolean(status?.updates), online === false)

  /** A server without settings in the app opens on the general page instead. */
  function openServerSettings(page: SettingsPage = 'general') {
    mirror.refresh()
    setSettings(page)
  }

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.also ? 12_000 : 6000)
    return () => clearTimeout(timer)
  }, [toast])

  function toggleSidebar(next: boolean) {
    setSidebarAnim(next)
    setSidebar(next)
  }

  function openView(next: View) {
    setSidebarAnim(false)
    setView(next)
    if (next === 'workflows') setFlowId('')
    setFlowTalk(false)
    if (narrow) closePanels()
  }

  /** No chat: a new side thread, with the passage it is about. */
  function go(id: string | null, from?: Chat['origin']) {
    setSidebarAnim(false)
    setView('chats')
    closeTask()
    open(id, from)
    if (narrow) setSidebar(false)
  }

  /** An empty thread that hangs under another one. Nothing said there goes along. */
  function goUnder(chat: Chat) {
    go(null, { chat: chat.id })
    input.current?.focus()
  }

  /** What can be done with a chat besides opening and renaming it. */
  const actionsOf = (chat: Chat): MenuItem[] => chat.main ? [
    ...(chat.messages.length > 0 ? [
      { label: t('Share'), icon: 'share' as const, run: () => void share(chat) },
      { label: t('Start afresh'), icon: 'newChat' as const, apart: true, sure: t('Move this talk to a thread?'), run: () => {
        go(chat.id)
        startFresh()
      } },
    ] : []),
  ] : [
    ...(canNest ? [
      ...(chat.archived ? [] : [{ label: t('New thread under this one'), icon: 'add' as const, run: () => goUnder(chat) }]),
      { label: t('Move under another thread'), icon: 'fromMain' as const, run: () => setPlacing(chat.id) },
    ] : []),
    ...(hasOutcome(chat) && !inFlight.includes(chat.id) ? [{ label: t('Send the outcome to the main chat'), icon: 'toMain' as const, off: reporting.includes(chat.id), run: () => void sendOutcome(chat) }] : []),
    ...(status?.notes ? [{ label: t('Notes'), icon: 'memory' as const, run: () => setNoting(chat.id) }] : []),
    { label: t('Share'), icon: 'share', run: () => void share(chat) },
    { label: chat.archived ? t('Take out of the archive') : t('Archive'), icon: chat.archived ? 'unarchive' : 'archive', apart: true, run: () => {
      archive(chat, !chat.archived)
      if (!chat.archived) setToast({ text: t('Thread archived'), action: t('Undo'), run: () => archive(chat, false) })
    } },
    { label: t('Delete'), icon: 'remove', danger: true, run: () => {
      remove(chat)
      const undo = { action: t('Undo'), run: () => restore(chat) }
      setToast({ text: t('Thread deleted'), ...undo })
      if (status?.notes) void tellLeft(chat, undo)
    } },
  ]

  async function tellLeft(chat: Chat, undo: { action: string; run(): void }) {
    const count = factsOnlyFrom(await getMemory().catch(() => undefined), chat.id).length
    if (count > 0) setToast({ text: t('Thread deleted. Facts Meld Bot still remembers from it: {count}', { count }), ...undo, also: { action: t('Show'), run: () => setLeaving({ chat: chat.id, title: chat.title }) } })
  }

  async function sendOutcome(chat: Chat) {
    if (await report(chat)) setToast({ text: t('The outcome is in the main chat'), action: t('Open'), run: () => main && go(main.id) })
  }

  /** A clean thread about one message: only the message goes along. */
  function openThread(message: Message) {
    if (active) go(null, { chat: active.id, message: message.id, text: quoteOf(message) })
    input.current?.focus()
  }

  function goToFlows(id = '') {
    setSidebarAnim(false)
    setView('workflows')
    setFlowId(id)
    setFlowTalk(false)
    if (narrow) setSidebar(false)
  }
  const wanted = notifications.chat ? everyChat.find(({ id }) => id === notifications.chat) : undefined
  const openWanted = useEffectEvent(() => {
    if (wanted?.workflow) goToFlows(wanted.workflow)
    else if (wanted) go(wanted.id)
    if (wanted) setSettings(null)
    notifications.opened()
  })
  const reachable = begun && (Boolean(wanted) || (Boolean(notifications.chat) && online === true))
  useEffect(() => {
    if (reachable) openWanted()
  }, [reachable, wanted?.id])

  function removeFlow(id: string) {
    if (flowId === id) setFlowId('')
    mirror.removeWorkflow(id).catch((error: Error) => onProblem(fromServer(error.message)))
  }

  /** In a narrow window the panels lie over the chat. */
  function closePanels() {
    setSidebarAnim(false)
    setSidebar(false)
    setAside(false)
  }

  async function share(chat: Chat) {
    const text = chat.messages
      .filter((message) => message.text && !message.step && !isNotice(message))
      .map((message) => `${message.role === 'user' ? t('You') : agentOf(agents, LEAD).name}: ${message.text}`)
      .join('\n\n')
    try {
      if (matchMedia('(pointer: coarse)').matches && navigator.share) return await navigator.share({ title: nameOf(chat), text })
      await navigator.clipboard.writeText(text)
      setToast({ text: t('Chat copied') })
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setToast({ text: t('Could not share the chat') })
    }
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    // Esc first closes the window above the panel.
    if (event.key === 'Escape' && narrow && (sidebar || aside) && !document.querySelector('dialog[open]')) return closePanels()
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
    const key = event.key.toLowerCase()
    if (key !== 'k' && key !== 'b') return
    event.preventDefault()
    if (key === 'k') go(null)
    else if (view === 'chats') toggleSidebar(!sidebar)
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    addEventListener('keydown', listener)
    return () => removeEventListener('keydown', listener)
  }, [])

  if (!welcomed && !setup && online && status && !status.locked) {
    if (isNewServer(status, chats)) {
      setSetup(true)
      setSettings('accounts')
    } else setWelcomed(true)
  }
  const setupLeft = setup && !settings && !tuning && online && accounts.every(({ details, error }) => details || error)
  const connected = accounts.some(({ details }) => details)
  const finishSetup = useEffectEvent(async () => {
    if (!status) return
    try {
      const team = shareAccounts(status.agents, accounts)
      if (Object.keys(team).length > 0) setStatus(await saveAgents(team))
      setWelcomed(true)
      if (connected) setSetup(false)
    } catch (error) {
      setToast({ text: (error as Error).message, action: t('Try again'), run: () => void finishSetup() })
    }
  })
  useEffect(() => {
    if (setupLeft) void finishSetup()
  }, [setupLeft, connected])

  const closeSettings = () => setSettings(null)
  const dialog = settings === 'user' ? (
    <UserSettings
      technical={technical}
      onTechnical={setTechnical}
      theme={theme}
      onTheme={(next) => {
        setTheme(next)
        setDesktopTheme(undefined)
      }}
      notifications={notifications.setting}
      onLock={status?.protected ? async () => {
        await notifications.pause()
        setPassword('')
        setStatus({ ...status, ready: false, locked: true })
        closeSettings()
      } : undefined}
      onClose={closeSettings}
    />
  ) : settings && (
    <ServerSettings
      updates={updates}
      onReconnect={mirror.wake}
      page={settings}
      name={server}
      status={status}
      online={online !== false}
      accounts={accounts}
      check={check}
      onStatus={setStatus}
      onPair={() => setPairing(true)}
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

  const narrowNav = narrow ? (
    <div className="pane-views" role="navigation" aria-label={t('Views')}>
      <Round kind="floating" size="large" icon="chats" label={t('Chats')} pressed={view === 'chats'} onPress={() => openView('chats')} />
      {hasWorkflows && <Round kind="floating" size="large" icon="workflow" label={t('Workflows')} pressed={view === 'workflows'} onPress={() => openView('workflows')} />}
      {hasConnections && <Round kind="floating" size="large" icon="connections" label={t('Connections')} pressed={view === 'connections'} onPress={() => openView('connections')} />}
    </div>
  ) : undefined

  return (
    <ShowTechnical value={technical}>
    <ServerVoice value={status?.speech ?? false}>
    <div
      ref={applySidebarWidth}
      className="app"
      inert={covered}
      data-view={view}
      data-sidebar={view === 'chats' && sidebar}
      data-sidebar-anim={(view === 'chats' && sidebar && sidebarAnim) || undefined}
      data-aside={view === 'chats' ? aside : Boolean(flow) && flowChat && !narrow}
      onTransitionEnd={(event) => {
        if (sidebarAnim && (event.propertyName === 'width' || event.propertyName === 'transform') && event.target instanceof HTMLElement && event.target.classList.contains('sidebar')) {
          setSidebarAnim(false)
        }
      }}
    >
      {covered && createPortal(<Splash />, document.body)}
      <MarkFilter />
      {titlebar && (
        <Titlebar
          accounts={online === false ? [] : accounts}
          narrow={narrow}
          view={view}
          onView={openView}
          hasWorkflows={hasWorkflows}
          hasConnections={hasConnections}
          sidebar={sidebar}
          onSidebar={toggleSidebar}
          onSearch={openSearch}
          back={view === 'chats' ? back : view === 'workflows' && flow ? () => setFlowId('') : () => openView('chats')}
          forward={view === 'chats' ? forward : undefined}
        >
          {flow && <ChatTitle
            key={flow.id}
            title={flow.name}
            about={{ name: t('Name of the workflow'), actions: t('Workflow actions') }}
            onRename={(name) => void mirror.editWorkflow(flow.id, [{ op: 'rename', name }]).catch((error: Error) => onProblem(fromServer(error.message)))}
            // A workflow is removed for good, so it needs a second click.
            items={[{ label: t('Remove the workflow'), icon: 'remove', danger: true, sure: t('Remove for good?'), run: () => removeFlow(flow.id) }]}
          />}
          {view === 'chats' && active?.main && (
            <ChatTitle
              key={active.id}
              title={nameOf(active)}
              about={{ name: t('Name of the thread'), actions: t('Chat actions') }}
              items={actionsOf(active)}
            />
          )}
        </Titlebar>
      )}

      <ServerNotice updates={updates} offline={online === false} onReconnect={mirror.wake} />
      <div className="body">
        {view === 'chats' && (
          <>
            <Sidebar
              open={sidebar}
              narrow={narrow}
              chats={chats}
              main={main}
              active={activeId ?? null}
              busy={inFlight}
              doing={main && turns[main.id] && statusOf(turns[main.id], LEAD, (id) => agentOf(agents, id).name)}
              onToggle={toggleSidebar}
              onSearch={openSearch}
              onWorkflows={hasWorkflows ? () => openView('workflows') : undefined}
              onConnections={hasConnections ? () => openView('connections') : undefined}
              onOpen={(id) => go(id)}
              onNew={() => go(null)}
              onNewUnder={canNest ? goUnder : undefined}
              onSettings={status ? () => setTuning('memory') : undefined}
              actionsOf={actionsOf}
              onEdit={(chat) => setShaping(chat.id)}
              onArrange={arrange}
              foot={<ServerIsland name={server} servers={servers} online={online !== false} update={updates.offered} updating={Boolean(updates.progress)} onServer={() => openServerSettings()} onUser={() => setSettings('user')} />}
            />
            {sidebar && !narrow && <PanelResize side="left" />}
          </>
        )}
        <div className="scrim" onClick={closePanels} />

        {view === 'workflows' ? (
          <Workflows
            mirror={mirror}
            status={status}
            server={serverLabel}
            loaded={online !== null}
            workflows={workflows}
            runs={runs}
            edits={edits}
            schedules={schedules}
            open={flow}
            accounts={accounts}
            narrow={narrow}
            nav={narrowNav}
            chatOpen={narrow ? flowTalk : flowChat}
            onChat={narrow ? setFlowTalk : setFlowChat}
            onOpen={goToFlows}
            onRemove={removeFlow}
            asks={flowAsks(everyAsk, workflows)}
            onAnswer={answer}
            onNotice={onProblem}
            onAccounts={() => openServerSettings('accounts')}
          />
        ) : view === 'connections' ? (
          <Connections narrow={narrow} nav={narrowNav} status={status} online={online !== false} onSetup={() => openServerSettings('apps')} />
        ) : (
        <>
        <main className="main" data-empty={first || undefined}>
          <header className="topbar" data-thread={side ? true : undefined}>
            {backToMain && (narrow
              ? <Round kind="floating" size="large" icon="back" label={t('Main chat')} onPress={backToMain} />
              : <Button className="thread-back" kind="quiet" size="small" icon="back" label={t('Main chat')} about={t('Main chat')} onPress={backToMain} />)}
            {narrow && (
              <>
                <Round
                  kind="floating"
                  size="large"
                  icon="panel"
                  label={t('Chats panel')}
                  aria-expanded={sidebar}
                  aria-controls="history"
                  onPress={() => toggleSidebar(true)}
                />
                {active?.main && <Round kind="floating" size="large" icon="newChat" label={t('New thread')} onPress={() => go(null)} />}
              </>
            )}
            <Island key={active?.id ?? 'new'} title={active ? side?.title : t('New thread')} look={active ? side : markOf(look, chats)} status={status} own={picked} onMain={backToMain} onSettings={() => setTuning('memory')} />
            {/* In a phone browser there is no top bar with the chat menu. */}
            <div className="topbar-end">
              {side ? (
                <Actions key={side.id} large label={t('Chat actions')} items={[
                  { label: t('Name, icon and purpose'), icon: 'edit', run: () => setShaping(side.id) },
                  ...(narrow ? [{ label: t('New thread'), icon: 'newChat' as const, run: () => go(null) }] : []),
                  ...actionsOf(side),
                ]} />
              ) : active && !titlebar && actionsOf(active).length > 0 && <Actions large label={t('Chat actions')} items={actionsOf(active)} />}
              <AsideButton open={aside} onPress={() => setAside(!aside)} />
            </div>
          </header>

          {first ? (
            active?.main ? <Welcome />
              : side ? <div className="thread-begins column"><Origin chat={side} source={source && nameOf(source)} onSource={source && (() => go(source.id))} onEdit={() => setShaping(side.id)} /></div>
                : <NewThread look={look} others={chats} onChange={setLook} onCreate={() => void create()} under={canNest ? opener : undefined} onTop={() => open(null)} quote={origin?.text} onDrop={() => open(null, opener && canNest ? { chat: opener.id } : undefined)} />
          ) : known || active ? (
            <TaskReferences value={mentionable}>
              {focused && <TaskBar task={focused} onWorkflow={goToFlows} onClose={() => closeTask(focus?.from)} />}
              <Thread blocked={blocked} showBrowser={status?.browser} key={`${active?.id} ${focused?.id ?? ''}`} only={focusedMessages} chat={active ?? { id: '', title: '', updatedAt: 0, messages: [] }}
                head={side && <Origin chat={side} source={source && nameOf(source)} onSource={source && (() => {
                  go(source.id)
                  aim(side.origin?.message)
                })} onEdit={() => setShaping(side.id)} />}
                onThread={online === false ? undefined : openThread}
                threadOf={(from) => {
                  const chat = chatOf(from, chats)
                  return chat ? { chat, open: () => go(chat.id) } : undefined
                }} turn={turn} line={line} goal={focused ? undefined : goal} onRetry={() => {
                if (focus) closeTask()
                retry(think)
              }} onPicture={loadPicture} onChoose={(message, answer, reply) => answerChoice(message, answer, reply, think).then(() => focus && closeTask())} react={canReact ? react : undefined}
                changes={canEdit ? { edit: (message, text) => {
                  if (focus) closeTask()
                  edit(message, text, think)
                }, branch, continuesInCopy } : undefined} />
            </TaskReferences>
          ) : (
            <div className="loading"><Spinner size="large" label={t('Loading chats…')} /></div>
          )}
          <div className="column dock">
            <Consent key={active?.id ?? 'new'} asks={asks} safe={status?.safe ?? false} onAnswer={answer} />
            {waiting?.workflow ? (
              <Button
                className="elsewhere"
                kind="raised"
                size="tiny"
                lead={<Icon name="workflow" size={20} />}
                label={waiting.workflow.name}
                trail={<small>{t('Waits for you')}</small>}
                onPress={() => goToFlows(waiting.workflow?.id)}
              />
            ) : elsewhere && (
              <Button
                className="elsewhere"
                kind="raised"
                size="tiny"
                lead={elsewhere.main ? <LiveAvatar size={20} /> : <ThreadIcon look={elsewhere} size={20} />}
                label={nameOf(elsewhere)}
                trail={<small>{waiting ? t('Waits for you') : elsewhere.unread ? t('new reply') : t('writing…')}</small>}
                onPress={() => go(elsewhere.id)}
              />
            )}
            {side && <Renamed chat={side} onUndo={() => rename(side.id, side.renamed!.from)} onKeep={() => keepName(side.id)} />}
            <PendingChoice messages={active?.messages} turn={turn} onShow={closeTask} />
            <Background workflows={workflows} runs={runs} jobs={jobs} turns={turns} tasks={tasks} chat={active?.id} onOpen={goToFlows} onTask={openTask} />
            <Composer
              busy={Boolean(turn)}
              input={input}
              insertRef={draft}
              suggestion={active?.next}
              slot={active?.id}
              dictation={status?.dictation}
              skills={status?.shared?.skills}
              onSkills={status?.editable && status.shared ? () => setTuning('skills') : undefined}
              think={think}
              onThink={setThink}
              onNotice={(text) => setToast({ text })}
              onSend={(text, files) => {
                if (status && !(job ?? status).ready) {
                  openServerSettings('accounts')
                  return false
                }
                if (focus) closeTask()
                send(text, files, think, LEAD)
                return true
              }}
              onStop={() => active && stop(active.id)}
            />
            <div className="dock-foot">
              {canSetAccess && <AccessMode key={active?.id ?? 'new'} mode={access} safe={status?.safe ?? false} onChange={setAccess} />}
              <ModelInfo key={`model ${active?.id ?? 'new'}`} job={job} own={own} common={status?.agents[LEAD]} onJob={canSetJob ? setJob : undefined} accounts={accounts} messages={active?.messages} filled={active?.filled} status={status} think={think} onStatus={setStatus} />
            </div>
          </div>
          {first && active?.main && <Starters skills={status?.shared?.skills} insert={(text) => draft.current?.(text)} />}
        </main>
        {aside && !narrow && <PanelResize side="right" />}
        <Aside open={aside} narrow={narrow} onClose={closePanels}>
          {panels.length > 1 && <AsideTabs views={panels} shown={panelShown} onPick={setPanel} />}
          {panelShown === 'tasks' ? (
            <ChatTasks
              tasks={chatTasks}
              focused={focused?.id}
              onOpen={(id) => {
                openTask(id)
                if (narrow) closePanels()
              }}
            />
          ) : panelShown === 'files'
            ? <AgentFiles mirror={mirror} onProblem={onProblem} />
            : <>
              {status?.desktop && <DesktopButton safe={status.safe} />}
              <Browser key={active?.id} chat={active?.id} open={aside} available={status?.browser ?? false} />
            </>}
        </Aside>
        </>
        )}
      </div>

      <div className="toast-area" role="status">
        {shown && (
          <div className="toast">
            {shown.text}
            {[shown.also, shown.action && { action: shown.action, run: () => shown.run?.() }].map((one) => one && (
              <Button
                key={one.action}
                kind="link"
                label={one.action}
                onPress={() => {
                  setToast(null)
                  one.run()
                }}
              />
            ))}
          </div>
        )}
      </div>

      {dialog}
      {pairing && <Pairing origin={status?.httpsOrigin ?? location.origin} devices={Boolean(status?.devices)} onClose={() => setPairing(false)} />}
      {searching && (
        <ChatSearch
          chats={chats}
          activeId={active?.id}
          busy={replying}
          onOpen={(id, message) => {
            go(id)
            aim(message)
          }}
          onRemove={remove}
          onRestore={restore}
          onClose={() => setSearching(false)}
        />
      )}
      {shaped && <ThreadEditor key={shaped.id} chat={shaped} canKeep={Boolean(status?.notes)} onSave={(look) => changeThread(shaped.id, look)} onClose={() => setShaping(null)} />}
      {placed && <ThreadPlace key={placed.id} chat={placed} chats={chats} onPick={(under) => nest(placed.id, under)} onClose={() => setPlacing(null)} />}
      {noted && <ThreadNotes key={noted.id} chat={noted} chats={chats} online={online !== false} onClose={() => setNoting(null)} />}
      {leaving && <LeftFacts {...leaving} chats={chats} online={online !== false} onClose={() => setLeaving(null)} />}
      {tuning && status && (
        <BotSettings page={tuning} status={status} online={online !== false} accounts={accounts} chats={chats} onSource={(chat, message) => {
          setTuning(null)
          go(chat)
          aim(message)
        }} onStatus={setStatus} onClose={() => setTuning(null)} />
      )}
    </div>
    </ServerVoice>
    </ShowTechnical>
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

/** iOS does not shrink the layout when the keyboard slides up, so we measure the visible area ourselves. */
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
