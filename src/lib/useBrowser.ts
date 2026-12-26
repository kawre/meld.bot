import { useEffect, useState } from 'react'
import { t, type Text } from '../i18n/index.ts'
import type { BrowserEvent, BrowserStep } from '../types.ts'
import { type Connection, controlBrowser, watchBrowser } from './api.ts'

const PAUSE = 2000
/** The server speaks up every 15 s; a longer silence is a broken connection. */
const SILENCE = 25_000

/** What the panel can say instead of the picture. */
export const browserText = {
  none: 'Agents have a browser of their own only on a server in containers. There you can watch it live here.',
  idle: 'When an agent uses the browser in this chat, you will see it here live.',
  lost: 'No connection to the browser. Trying again…',
  closed: 'This tab is already closed.',
} as const satisfies Record<string, Text>

const steps: Record<string, Text> = {
  browser_request_takeover: 'Waits for your help',
  browser_navigate: 'Opens a page',
  browser_navigate_back: 'Goes back',
  browser_click: 'Clicks',
  browser_mouse_click_xy: 'Clicks',
  browser_hover: 'Points at',
  browser_mouse_move_xy: 'Points at',
  browser_drag: 'Drags',
  browser_mouse_drag_xy: 'Drags',
  browser_type: 'Types',
  browser_fill_form: 'Fills in a form',
  browser_select_option: 'Picks from a list',
  browser_press_key: 'Presses a key',
  browser_file_upload: 'Adds a file',
  browser_snapshot: 'Reads the page',
  browser_find: 'Searches the page',
  browser_take_screenshot: 'Takes a picture of the page',
  browser_tabs: 'Works with tabs',
  browser_wait_for: 'Waits',
  browser_evaluate: 'Runs a script on the page',
  browser_run_code_unsafe: 'Runs a script on the page',
  browser_close: 'Finishes with the browser',
}
export const stepText = ({ tool }: BrowserStep) => t(Object.hasOwn(steps, tool) ? steps[tool] : 'Works in the browser')

/** Nothing has come yet: neither who has a browser open nor, later, the picture. */
export const isComing = (view: BrowserEvent | null | undefined) =>
  !view || (view.image === undefined && view.screens.some(({ agent }) => agent === view.agent))

/**
 * The agents' browser in one chat, live. It is watched only while `on`, because the pictures cost data;
 * after that the last one stays. Give the component a `key` with the chat.
 */
export function useBrowser(chat: string | undefined, on: boolean, to?: Connection) {
  const [picked, pick] = useState<string>()
  const [view, setView] = useState<BrowserEvent | null>(null)
  const [lost, setLost] = useState(false)
  const [failure, setFailure] = useState<{ token: string; message: string }>()

  useEffect(() => {
    if (!chat || !on) return
    let link: AbortController | undefined
    let timer: ReturnType<typeof setTimeout>
    let over = false
    async function follow() {
      const controller = new AbortController()
      link = controller
      let lastSign = Date.now()
      const guard = setInterval(() => Date.now() - lastSign > SILENCE && controller.abort(), 5000)
      try {
        for await (const event of watchBrowser(chat!, picked, controller.signal, () => (lastSign = Date.now()), to)) {
          if (over) return
          setLost(false)
          // Without a new picture the previous one still holds.
          setView((before) => ({ ...event, image: event.image === undefined ? before?.image : event.image }))
        }
      } catch {
        // Below we try again.
      } finally {
        clearInterval(guard)
        controller.abort()
      }
      if (over) return
      setLost(true)
      timer = setTimeout(follow, PAUSE)
    }
    void follow()
    return () => {
      over = true
      clearTimeout(timer)
      link?.abort()
    }
  }, [chat, on, picked, to])

  const screens = view?.screens ?? []
  const screen = screens.find(({ agent }) => agent === view?.agent)
  const token = !lost && on && screen?.control
  const control = token && screen && chat ? async (point?: { x: number; y: number }) => {
    setFailure(undefined)
    try {
      await controlBrowser(chat, screen.agent, token, point, to)
    } catch (error) {
      setFailure({ token, message: (error as Error).message })
    }
  } : undefined
  const warnings = {
    checking: 'The site is checking the browser.',
    'needs-user': 'The site requires verification.',
    blocked: 'The site denied access.',
  } as const
  const notice = token ? (failure?.token === token ? failure.message : t('Enlarge the page to click. Return control when done.'))
    : screen?.challenge && t(warnings[screen.challenge])
  const loading = Boolean(chat) && on && !lost && isComing(view)
  return { screens, screen, loading, image: view?.image ? `data:image/jpeg;base64,${view.image}` : null, lost, pick, control, notice }
}
