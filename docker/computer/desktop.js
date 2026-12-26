import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { createKeyboard } from './keyboard.js'

const PACE = 300
const MOVING = 80
const PATIENCE = 10_000
const LEASE = 3 * 60_000
const DEVICE = /^[A-Za-z0-9-]{8,64}$/
const SHOT = 'set -o pipefail; scrot --silent --pointer --quality 75 --format jpg - | cat'
const MAX_BODY = 8192
const MAX_TEXT = 100
const MAX_STEPS = 20
const BUTTONS = { left: 1, middle: 2, right: 3 }
const MODIFIERS = new Set(['ctrl', 'alt', 'shift'])
const KEYS = {
  Enter: 'Return', Backspace: 'BackSpace', Delete: 'Delete', Tab: 'Tab', Escape: 'Escape', Insert: 'Insert',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Home: 'Home', End: 'End', PageUp: 'Prior', PageDown: 'Next',
  ' ': 'space', '-': 'minus', '=': 'equal', '+': 'plus', ',': 'comma', '.': 'period', '/': 'slash',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`F${index + 1}`, `F${index + 1}`])),
}

const isShare = (value) => typeof value === 'number' && value >= 0 && value < 1

function keyOf({ key, with: modifiers = [] }) {
  if (typeof key !== 'string' || !Array.isArray(modifiers) || !modifiers.every((one) => MODIFIERS.has(one))) return
  const name = Object.hasOwn(KEYS, key) ? KEYS[key] : /^[a-z0-9]$/i.test(key) ? key.toLowerCase() : undefined
  return name && [...new Set(modifiers), name].join('+')
}

export function commandOf(input, { width, height }) {
  const { action, x, y, toX, toY, button = 'left', steps, text } = Object(input)
  const at = (left, top) => [String(Math.floor(left * width)), String(Math.floor(top * height))]
  if (action === 'type') {
    if (typeof text !== 'string' || !text || text.length > MAX_TEXT || text.includes('\0')) return
    return { text }
  }
  if (action === 'key') {
    const key = keyOf(input)
    return key && { args: ['key', '--clearmodifiers', key] }
  }
  if (!isShare(x) || !isShare(y)) return
  const move = ['mousemove', ...at(x, y)]
  if (action === 'move') return { args: move }
  if (action === 'click' && Object.hasOwn(BUTTONS, button)) return { args: [...move, 'click', String(BUTTONS[button])] }
  if (action === 'scroll' && Number.isInteger(steps) && steps !== 0 && Math.abs(steps) <= MAX_STEPS)
    return { args: [...move, 'click', '--repeat', String(Math.abs(steps)), '--delay', '10', steps < 0 ? '4' : '5'] }
  if (action === 'drag' && isShare(toX) && isShare(toY)) {
    const way = Array.from({ length: 8 }, (_, index) => (index + 1) / 8).flatMap((part) =>
      ['mousemove', ...at(x + (toX - x) * part, y + (toY - y) * part), 'sleep', '0.02'])
    return { args: [...move, 'mousedown', '1', 'sleep', '0.05', ...way, 'mouseup', '1'], undo: ['mouseup', '1'] }
  }
}

function execute(env) {
  return (command, args, text = '') => new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['pipe', 'pipe', 'ignore'], timeout: PATIENCE, killSignal: 'SIGKILL' })
    const chunks = []
    child.stdout.on('data', (chunk) => chunks.push(chunk))
    child.stdin.on('error', () => {}).end(text)
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`${command} did not work`))))
  })
}

export function createDesktop({ env, pace = PACE, lease = LEASE, settle, run = execute(env) }) {
  let shot
  let size
  let last = Promise.resolve()
  const type = createKeyboard({ run, settle })
  let holder = null
  let turns = 0
  let timer
  let returned = Promise.withResolvers()

  function release() {
    clearTimeout(timer)
    holder = null
    returned.resolve(true)
  }

  function hold(device) {
    if (!holder) returned = Promise.withResolvers()
    if (holder !== device) turns++
    holder = device
    clearTimeout(timer)
    timer = setTimeout(release, lease)
    timer.unref()
  }

  async function free(patience, signal) {
    if (!holder) return true
    const stop = new AbortController()
    const late = wait(patience, false, { signal: signal ? AbortSignal.any([signal, stop.signal]) : stop.signal }).catch(() => false)
    return Promise.race([returned.promise, late]).finally(() => stop.abort())
  }

  const shoot = () => (shot ??= run('bash', ['-c', SHOT])
    .then((picture) => picture.toString('base64')).finally(() => (shot = undefined)))

  async function* watch(gone) {
    let told
    let said
    while (!gone.aborted) {
      const image = await shoot().catch(() => told)
      const now = holder
      const moving = image !== told
      if (image !== told || now !== said) yield { holder: now, ...(image !== told && { image }) }
      told = image
      said = now
      await wait(moving ? Math.min(pace, MOVING) : pace, undefined, { signal: gone }).catch(() => {})
    }
  }

  async function perform(input) {
    if (!size) {
      const [width, height] = (await run('xdotool', ['getdisplaygeometry'])).toString().trim().split(' ').map(Number)
      if (!(width > 0 && height > 0)) throw new Error('The screen has no size')
      size = { width, height }
    }
    const command = commandOf(input, size)
    if (!command) return false
    try {
      await (command.text ? type(command.text) : run('xdotool', command.args))
    } catch (error) {
      if (command.undo) await run('xdotool', command.undo).catch(() => {})
      throw error
    }
    return true
  }

  async function act(input) {
    const { action, device } = Object(input)
    if (typeof device !== 'string' || !DEVICE.test(device)) return 400
    if (action === 'take') {
      hold(device)
      return 204
    }
    if (action === 'release') {
      await last
      if (holder === device) release()
      return 204
    }
    if (holder !== device) return 409
    hold(device)
    if (action === 'keep') return 204
    const turn = last.then(() => (holder === device ? perform(input).then((done) => (done ? 204 : 400)) : 409))
    last = turn.catch(() => {})
    return turn.catch(() => 503)
  }

  async function receive(req, res) {
    const chunks = []
    let length = 0
    for await (const chunk of req) {
      if ((length += chunk.length) > MAX_BODY) return void res.writeHead(413, { connection: 'close' }).end()
      chunks.push(chunk)
    }
    let input
    try {
      input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return void res.writeHead(400).end()
    }
    res.writeHead(await act(input)).end()
  }

  return { watch, act, receive, free, held: () => holder !== null, turns: () => turns }
}
