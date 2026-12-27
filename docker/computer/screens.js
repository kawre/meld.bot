// What the agents do in the browser, for the people watching: whose tab is which, the latest steps and a live picture.
import { setTimeout as wait } from 'node:timers/promises'

const MAX_STEPS = 30
const MAX_SCREENS = 50
const MAX_TEXT = 300
/** How often the picture is taken. An unchanged one is not sent. */
const PACE = 500
const MOVING = 80
const QUALITY = 80
const PATIENCE = 3000

const short = (text) => (typeof text === 'string' ? text.slice(0, MAX_TEXT) : '')
/** What a step is about. Typed text is left out, because it may be a password. */
const detailOf = (tool, { url, element, startElement, key, text } = {}) =>
  short(url ?? element ?? startElement ?? (tool === 'browser_press_key' ? key : tool === 'browser_wait_for' ? text : ''))

/**
 * @param {object} options
 * @param {string} options.cdp address of the browser's debugging port
 * @param {number} [options.pace]
 */
export function createScreens({ cdp, pace = PACE }) {
  /** One per agent in a chat. It outlives the reply, so its result can still be seen. */
  const screens = new Map()
  let steps = 0

  /** Everything one agent does in one chat; without a chat nobody can watch, so nothing is kept. */
  function open({ chat, agent }) {
    if (!chat || !agent) return { begin: () => () => {}, show() {}, control() {} }
    const key = JSON.stringify([chat, agent])
    const get = () => {
      const screen = screens.get(key) ?? { chat, agent, tab: '', steps: [], used: 0 }
      screens.set(key, screen)
      if (screens.size > MAX_SCREENS) screens.delete(screens.keys().next().value)
      return screen
    }
    return {
      /** Notes a step; call the result when it ends. */
      begin(tool, args) {
        const screen = get()
        const step = { id: ++steps, tool, detail: detailOf(tool, args), state: 'working' }
        screen.used = step.id
        screen.steps = [...screen.steps, step].slice(-MAX_STEPS)
        return (done) => void (step.state = done ? 'done' : 'failed')
      },
      /** The tab the agent is in now. */
      show: (tab, challenge) => Object.assign(get(), { tab, challenge }),
      control: token => void (get().control = token),
    }
  }

  const listTabs = async () => {
    try {
      const tabs = await (await fetch(`${cdp}/json/list`, { signal: AbortSignal.timeout(PATIENCE) })).json()
      return new Map(tabs.map((tab) => [tab.id, tab]))
    } catch {
      // The browser is just starting again.
      return undefined
    }
  }

  /** Changes on the agents' screens in one chat, with the picture of one of them: the given agent or the last active one. */
  async function* watch({ chat, agent }, gone) {
    let camera
    let told
    let picture
    let tabs = new Map()
    let missing
    let listed = -Infinity
    try {
      while (!gone.aborted) {
        const mine = [...screens.values()].filter((screen) => screen.chat === chat)
        const latest = mine.reduce((best, screen) => (best && best.used >= screen.used ? best : screen), undefined)
        const shown = mine.find((screen) => screen.agent === agent) ?? latest
        // Agents working at the same time must not take the picture away from each other.
        agent ??= shown?.agent
        if (mine.length > 0 && (performance.now() - listed >= pace || !tabs.has(shown?.tab))) {
          const current = await listTabs()
          if (!current || (shown?.tab && !current.has(shown.tab) && missing !== shown.tab)) {
            missing = current && shown?.tab
            await wait(pace, undefined, { signal: gone })
            continue
          }
          missing = current.has(shown?.tab) ? undefined : shown?.tab
          tabs = current
          listed = performance.now()
        }

        const tab = tabs.get(shown?.tab)
        if (camera?.tab !== tab?.id || camera?.closed) {
          if (camera?.tab !== tab?.id) picture = undefined
          camera?.close()
          camera = tab && openCamera(tab)
        }
        // A busy page may not give a picture in time; the previous one stays.
        const image = tab ? await camera.shoot().catch(() => picture ?? null) : null

        const state = {
          agent: shown?.agent ?? null,
          screens: mine.map(({ agent, tab, steps, challenge, control }) => ({
            agent, title: short(tabs.get(tab)?.title), url: short(tabs.get(tab)?.url), steps,
            ...(tabs.has(tab) && challenge && { challenge }),
            ...(image && agent === shown?.agent && tab === camera?.tab && control && { control }),
          })),
        }
        const text = JSON.stringify(state)
        if (text !== told || image !== picture) yield { ...state, ...(image !== picture && { image }) }
        told = text
        picture = image
        const rest = Math.min(pace, MOVING)
        await wait(rest, undefined, { signal: gone })
        await (camera ? camera.moved(pace - rest, gone) : wait(pace - rest, undefined, { signal: gone }))
      }
    } catch (error) {
      if (!gone.aborted) throw error
    } finally {
      camera?.close()
    }
  }

  return { open, watch }
}

/** Takes pictures of one tab, also when another one covers it. */
function openCamera({ id: tab, webSocketDebuggerUrl: address }) {
  const socket = new WebSocket(address)
  const calls = new Map()
  let count = 0
  let frame
  let unseen = []
  let lastFrame
  let lastShot
  let current
  let wake = () => {}
  const send = (method, params) => {
    socket.send(JSON.stringify({ id: ++count, method, params }))
    return count
  }
  async function capture() {
    const { promise, resolve, reject } = Promise.withResolvers()
    const id = send('Page.captureScreenshot', { format: 'jpeg', quality: QUALITY, optimizeForSpeed: true })
    const timer = setTimeout(reject, PATIENCE, new Error('No picture in time'))
    calls.set(id, { resolve, reject })
    try {
      return (await promise).data
    } finally {
      clearTimeout(timer)
      calls.delete(id)
    }
  }
  const camera = {
    tab,
    closed: false,
    close: () => socket.close(),
    async shoot() {
      await opened
      if (frame) {
        const image = frame
        frame = undefined
        if (!camera.closed) for (const sessionId of unseen) send('Page.screencastFrameAck', { sessionId })
        unseen = []
        if (image !== lastFrame) {
          current = lastFrame = image
          lastShot = undefined
        }
      } else {
        const image = await capture()
        if (image !== lastShot) current = lastShot = image
      }
      return current
    },
    async moved(patience, gone) {
      if (frame) return
      const stop = new AbortController()
      const moving = new Promise((resolve) => (wake = resolve))
      const late = wait(patience, undefined, { signal: AbortSignal.any([gone, stop.signal]) })
      await Promise.race([moving, late]).finally(() => stop.abort())
    },
  }
  const opened = new Promise((resolve, reject) => {
    socket.addEventListener('open', () => {
      send('Page.startScreencast', { format: 'jpeg', quality: QUALITY })
      resolve()
    })
    const end = () => {
      camera.closed = true
      const error = new Error('The tab is closed')
      reject(error)
      for (const call of calls.values()) call.reject(error)
    }
    socket.addEventListener('close', end)
    socket.addEventListener('error', end)
  })
  opened.catch(() => {})
  socket.addEventListener('message', ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data)
    if (method === 'Page.screencastFrame') {
      frame = params.data
      unseen.push(params.sessionId)
      wake()
    } else if (result?.data) calls.get(id)?.resolve(result)
    else calls.get(id)?.reject(new Error(error?.message ?? 'No picture'))
  })
  return camera
}
