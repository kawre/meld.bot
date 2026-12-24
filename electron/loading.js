export const SLOW = 6000
export const LIMIT = 30_000
const CHECK = 100

const INTERFACE = `(() => {
  const root = document.getElementById('root')
  if (!root) return document.readyState === 'loading' ? 'waiting' : 'foreign'
  const view = root.firstElementChild
  return view && !view.querySelector(':scope > .loading:only-child') ? 'ready' : 'waiting'
})()`

const REASONS = {
  refused: [-102],
  silent: [-7, -118, -109],
  unknown: [-105, -137],
  offline: [-106],
}

export function reasonOf(code) {
  if (code <= -200 && code > -300) return 'certificate'
  return Object.keys(REASONS).find((reason) => REASONS[reason].includes(code)) ?? 'interrupted'
}

export function followLoading(contents, onChange) {
  let state = { phase: 'ready', arrived: false }
  let opened = false
  let turn = 0
  let slow
  let limit
  let checks

  const set = (change) => {
    state = { ...state, ...change }
    onChange(state)
  }
  const rest = () => {
    turn++
    clearTimeout(slow)
    clearTimeout(limit)
    clearInterval(checks)
  }
  const isBusy = () => state.phase === 'connecting' || state.phase === 'slow'

  function begin() {
    rest()
    slow = setTimeout(() => set({ phase: 'slow' }), SLOW)
    limit = setTimeout(() => give('silent'), LIMIT)
    set({ phase: 'connecting', arrived: false, reason: undefined, status: undefined })
  }
  function fail(reason, status) {
    rest()
    set({ phase: 'failed', reason, status })
  }
  function give(reason) {
    fail(reason)
    contents.stop()
  }
  function look() {
    const mine = ++turn
    clearInterval(checks)
    checks = setInterval(async () => {
      const found = await contents.mainFrame.executeJavaScript(INTERFACE).catch(() => 'waiting')
      if (turn !== mine) return
      if (found === 'foreign') fail('foreign')
      if (found !== 'ready') return
      rest()
      opened = true
      set({ phase: 'ready' })
    }, CHECK)
  }

  contents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) begin()
  })
  contents.on('did-navigate', (_event, _url, status) => {
    if (!isBusy()) begin()
    if (status >= 400) return fail('status', status)
    clearTimeout(limit)
    limit = setTimeout(() => give('interface'), LIMIT)
    set({ arrived: true })
    look()
  })
  contents.on('did-fail-load', (_event, code, _text, _url, isMain) => {
    if (!isMain || !isBusy()) return
    if (code !== -3) return fail(reasonOf(code))
    if (opened && !state.arrived) look()
  })
  contents.on('destroyed', rest)

  return { read: () => state }
}
