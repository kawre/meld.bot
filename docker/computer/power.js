import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'

export function createPower({ start, idle, onSleep = () => {} }) {
  let machine
  let holds = 0
  let timer
  let turn = Promise.resolve()

  const queue = (job) => {
    const result = turn.then(job)
    turn = result.catch(() => {})
    return result
  }
  const off = () => queue(async () => {
    const old = machine
    machine = undefined
    if (!old) return false
    await onSleep()
    await old.stop()
    return true
  })
  const wake = () => queue(async () => {
    if (machine?.alive()) return
    const old = machine
    machine = undefined
    if (old) {
      await onSleep()
      await old.stop()
    }
    machine = await start()
  })
  const rest = () => {
    clearTimeout(timer)
    timer = setTimeout(() => holds === 0 && off().catch(console.error), idle)
    timer.unref()
  }
  function hold() {
    holds++
    clearTimeout(timer)
    let held = true
    return () => {
      if (!held) return
      held = false
      if (--holds === 0) rest()
    }
  }
  return { wake, hold, off, awake: () => Boolean(machine?.alive()) }
}

async function until(check, tries = 200) {
  for (let left = tries; left; left--) {
    if (await check()) return
    await wait(50)
  }
  throw new Error('The screen or the browser did not start in time')
}

async function end(child, patience) {
  if (child.exitCode !== null || child.signalCode !== null) return
  const gone = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')
  const timer = setTimeout(() => child.kill('SIGKILL'), patience)
  await gone
  clearTimeout(timer)
}

export async function startMachine({ env, home, cdp, proxy, tabs: most }) {
  const profile = `${home}/.browser`
  const saved = `${home}/.browser-tabs.json`
  const socket = `/tmp/.X11-unix/X${env.DISPLAY.slice(1)}`
  await Promise.all([`/tmp/.X${env.DISPLAY.slice(1)}-lock`, socket, ...['Lock', 'Socket', 'Cookie'].map((name) => `${profile}/Singleton${name}`)]
    .map((path) => rm(path, { force: true })))
  const children = []
  const run = (command, args) => {
    const child = spawn(command, args, { env, stdio: 'ignore' })
    child.on('error', () => {})
    children.unshift(child)
    return child
  }
  const stop = async () => {
    for (const child of children) if (child.pid) await end(child, 5000)
  }
  try {
    run('Xvfb', [env.DISPLAY, '-screen', '0', '1366x850x24', '-nolisten', 'tcp'])
    await until(() => existsSync(socket))
    run('openbox', [])
    const urls = await readFile(saved, 'utf8').then(JSON.parse).catch(() => [])
    const browser = run('chromium', [
      '--no-sandbox', '--test-type', `--remote-debugging-port=${new URL(cdp).port}`, `--user-data-dir=${profile}`,
      `--proxy-server=${proxy}`, '--no-first-run', '--no-default-browser-check', '--password-store=basic',
      '--disable-background-networking', '--start-maximized', ...(urls.length ? urls : ['about:blank']),
    ])
    const alive = () => browser.exitCode === null && browser.signalCode === null
    await until(() => {
      if (!alive()) throw new Error('The browser did not start')
      return fetch(`${cdp}/json/version`).then(({ ok }) => ok, () => false)
    })
    return {
      alive,
      async stop() {
        const open = await fetch(`${cdp}/json/list`, { signal: AbortSignal.timeout(2000) }).then((answer) => answer.json()).catch(() => null)
        if (open) {
          const pages = open.filter(({ type, url }) => type === 'page' && /^https?:/.test(url)).map(({ url }) => url)
          await writeFile(saved, JSON.stringify(pages.slice(0, most)))
        }
        await stop()
      },
    }
  } catch (error) {
    await stop()
    throw error
  }
}
