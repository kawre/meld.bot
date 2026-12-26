import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advise, createVerification, inspectPage } from '../docker/computer/verification.js'

const box = { x: 40, y: 200 }
const check = (kind, more) => ({ vendor: 'cloudflare', kind, checkbox: null, puzzle: false, ...more })
const running = check('non-interactive')
const turnstile = check('interactive', { vendor: 'turnstile', checkbox: box })
const captcha = check('interactive', { vendor: 'recaptcha', checkbox: box })
const click = { name: 'browser_mouse_click_xy', arguments: box }

function scene(at) {
  const clock = { time: 0 }
  const page = { isClosed: () => false, url: () => 'https://shop.test/' }
  const read = (detected, document = '1') => ({ detected, document, loading: false })
  const verification = createVerification({
    now: () => clock.time,
    wait: async (ms) => void (clock.time += ms),
    inspect: async () => at(clock.time, read),
    held: () => clock.held === true,
  })
  return { clock, page, verification, settle: (options) => verification.settle(page, options) }
}

test('a check that passes by itself is waited for, also over a slow reload', async () => {
  const { clock, settle } = scene((time, read) =>
    time < 3000 ? read(running) : time < 5000 ? undefined : time < 7000 ? { ...read(null, '2'), loading: true } : read(null, '2'))
  assert.equal((await settle()).state, 'cleared')
  assert.equal(clock.time, 7000)
  assert.deepEqual(await settle(), {})
})

test('one document is waited for only once, and a new one again', async () => {
  let document = '1'
  const { clock, settle } = scene((_, read) => read(running, document))
  assert.equal((await settle()).state, 'needs-user')
  assert.equal(clock.time, 15_000)
  await settle()
  assert.equal(clock.time, 15_000)
  document = '2'
  await settle()
  assert.equal(clock.time, 30_000)
})

test('a checkbox is offered until it is clicked, then the result is waited for once', async () => {
  const { clock, settle } = scene((_, read) => read(captcha))
  const offer = await settle()
  assert.equal(offer.state, 'click-once')
  assert.match(offer.note, /x 40 and y 200/)
  assert.equal((await settle({ action: { name: 'browser_type' } })).state, 'click-once')
  assert.equal((await settle({ action: { ...click, arguments: { x: 400, y: 200 } } })).state, 'click-once')
  assert.equal(clock.time, 0)
  const failed = await settle({ action: click })
  assert.equal(failed.state, 'needs-user')
  assert.match(failed.note, /did not pass/)
  assert.equal(clock.time, 6000)
  await settle({ action: click })
  assert.equal(clock.time, 6000)
})

test('Turnstile gets time to pass by itself before a click is offered', async () => {
  const stays = scene((_, read) => read(turnstile))
  assert.equal((await stays.settle()).state, 'click-once')
  assert.equal(stays.clock.time, 3000)
  const passes = scene((time, read) => read(time < 2000 ? turnstile : null))
  assert.equal((await passes.settle()).state, 'cleared')
})

test('a puzzle ends the wait after a click', async () => {
  const { clock, settle } = scene((time, read) => read(time < 1000 ? captcha : { ...captcha, checkbox: null, puzzle: true }))
  await settle()
  assert.equal((await settle({ action: click })).state, 'needs-user')
  assert.equal(clock.time, 1000)
})

test('after a takeover a running check may still pass, and only one that stays is a block', async () => {
  let passes = true
  const { page, verification, settle } = scene((time, read) => read(time < 4000 || !passes ? captcha : null))
  await settle({ wait: false })
  verification.returned(page)
  assert.equal((await settle()).state, 'cleared')
  passes = false
  await settle({ wait: false })
  verification.returned(page)
  const verdict = await settle()
  assert.equal(verdict.state, 'blocked')
  assert.match(verdict.note, /took over/)
})

test('a refusal is final, and waiting ends when the caller leaves or the user has the tab', async () => {
  const refused = scene((_, read) => read(check('block')))
  assert.equal((await refused.settle()).state, 'blocked')
  const left = scene((_, read) => read(running))
  assert.equal((await left.settle({ signal: AbortSignal.abort() })).state, 'checking')
  left.clock.held = true
  assert.equal((await left.settle()).state, 'checking')
  assert.equal(left.clock.time, 0)
  assert.equal(await scene(() => undefined).settle(), undefined)
})

test('the advice stands before the result', () => {
  const result = { content: [{ type: 'text', text: 'page' }] }
  assert.equal(advise(result, {}), result)
  assert.deepEqual(advise(result, { state: 'blocked', note: 'Stop.' }).content.map(({ text }) => text), ['Browser verification (blocked): Stop.', 'page'])
})

function fakePage({ title = '', text = '', matches = [], iframes = [], fields = {}, frames = [] }) {
  const element = (more) => ({
    checkVisibility: () => true, offsetWidth: 300, offsetHeight: 70, title: '',
    getBoundingClientRect: () => ({ left: 10, top: 100, right: 310, bottom: 170, width: 300, height: 70 }), ...more,
  })
  const all = (selector) =>
    selector === 'iframe' ? iframes.map((src) => element({ src }))
      : selector === 'iframe[title]' ? iframes.map((src) => element({ src, title: src }))
        : selector in fields ? [element({ value: fields[selector] })]
          : matches.some((one) => selector.includes(one)) ? [element()] : []
  const document = {
    title, readyState: 'complete', body: { textContent: text, innerText: text, querySelectorAll: all },
    querySelector: (selector) => all(selector)[0] ?? null, querySelectorAll: all,
  }
  return {
    frames: () => frames,
    evaluate: async (run) => {
      Object.assign(globalThis, { document, innerWidth: 1280, innerHeight: 720, getComputedStyle: () => ({ visibility: 'visible' }) })
      try {
        return run()
      } finally {
        for (const name of ['document', 'innerWidth', 'innerHeight', 'getComputedStyle']) delete globalThis[name]
      }
    },
  }
}

const TURNSTILE = "input[name='cf-turnstile-response']"
const RECAPTCHA = "textarea[name='g-recaptcha-response']"
const widget = (width, height) => ({
  url: () => 'https://challenges.cloudflare.com/turnstile',
  frameElement: async () => ({ boundingBox: async () => ({ x: 10, y: 100, width, height }) }),
})

test('security checks are recognized by vendor and kind', async () => {
  const cases = [
    [{ title: 'Just a moment...' }, 'cloudflare', 'non-interactive'],
    [{ matches: ['#cf-error-details'], text: 'Error 1020' }, 'cloudflare', 'block'],
    [{ matches: ['#challenge-form'] }, 'cloudflare', 'non-interactive'],
    [{ iframes: ['https://geo.captcha-delivery.com/x'] }, 'datadome', 'interactive'],
    [{ matches: ['#px-captcha'] }, 'perimeterx', 'interactive'],
    [{ text: 'Incapsula incident ID: 1' }, 'imperva', 'block'],
    [{ iframes: ['/_Incapsula_Resource?x'] }, 'imperva', 'interactive'],
    [{ title: 'Access Denied', text: 'Reference #18.2f' }, 'akamai', 'block'],
    [{ matches: ['#sec-if-cpt-container'] }, 'akamai', 'non-interactive'],
    [{ matches: ['#captcha-container'] }, 'aws-waf', 'interactive'],
    [{ matches: ['#challenge-container'] }, 'aws-waf', 'non-interactive'],
    [{ iframes: ['https://newassets.hcaptcha.com/x#frame=checkbox'] }, 'hcaptcha', 'interactive'],
    [{ iframes: ['https://www.google.com/recaptcha/api2/anchor?k=1'] }, 'recaptcha', 'interactive'],
    [{ text: 'Your request has been blocked' }, 'generic', 'block'],
    [{ text: 'Checking your browser' }, 'generic', 'non-interactive'],
    [{ text: 'Sprawdzanie przeglądarki' }, 'generic', 'non-interactive'],
    [{ text: 'Press & hold' }, 'generic', 'interactive'],
  ]
  for (const [page, vendor, kind] of cases) {
    const { detected } = await inspectPage(fakePage(page))
    assert.deepEqual([detected?.vendor, detected?.kind], [vendor, kind], JSON.stringify(page))
  }
})

test('ordinary pages and passed checks are left alone', async () => {
  for (const page of [
    { text: 'Welcome' },
    { text: 'Checking your browser '.repeat(500) },
    { text: 'Log in', fields: { [TURNSTILE]: '' } },
    { text: 'Verify you are human', fields: { [RECAPTCHA]: 'token' } },
  ]) assert.equal((await inspectPage(fakePage(page))).detected, null, JSON.stringify(page).slice(0, 80))
})

test('a Turnstile checkbox is found through its frame, unless it is too small', async () => {
  const at = async (...size) => (await inspectPage(fakePage({ fields: { [TURNSTILE]: '' }, frames: [widget(...size)] }))).detected
  assert.deepEqual((await at(300, 65)).checkbox, { x: 38, y: 133 })
  assert.equal((await at(130, 120)).checkbox, null)
  assert.equal(await at(0, 0), null)
})

test('a page that does not answer is given up', async () => {
  assert.equal(await inspectPage({ evaluate: () => new Promise(() => {}) }, 20), undefined)
  assert.equal(await inspectPage({ evaluate: async () => { throw new Error('gone') } }), undefined)
})
