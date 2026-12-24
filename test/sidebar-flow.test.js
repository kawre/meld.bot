import assert from 'node:assert/strict'
import { test } from 'node:test'
import { measureFlow, stepFlow, syncFlow } from '../src/lib/useFlow.ts'

function makeEl({ id, left = 0, top = 0, height = 0, rows = [], hasBack = false }) {
  const animations = []
  const back = hasBack
    ? {
        animations: [],
        animate(frames, options) {
          this.animations.push({ frames, options })
        },
      }
    : null
  return {
    dataset: { flow: id },
    offsetLeft: left,
    offsetTop: top,
    offsetHeight: height,
    rows,
    back,
    animations,
    animate(frames, options) {
      animations.push({ frames, options })
    },
    querySelector(selector) {
      return selector === ':scope > .group-back' ? back : null
    },
    querySelectorAll(selector) {
      return selector === '[data-flow]' ? rows : []
    },
  }
}

function makeNav(width, blocks) {
  return {
    clientWidth: width,
    querySelectorAll(selector) {
      return selector === ':scope > [data-flow]' ? blocks : []
    },
  }
}

const stackedPins = () => [
  makeEl({ id: 'meldbot', left: 4, top: 6, height: 100 }),
  makeEl({ id: 'byte', left: 4, top: 110, height: 100 }),
  makeEl({ id: 'luna', left: 4, top: 214, height: 100 }),
]

const rowPins = () => [
  makeEl({ id: 'meldbot', left: 4, top: 6, height: 100 }),
  makeEl({ id: 'byte', left: 92, top: 6, height: 100 }),
  makeEl({ id: 'luna', left: 180, top: 6, height: 100 }),
]

const initial = (mode = false) => ({ mode, width: 0, places: new Map(), drag: null })

test('first group expand after sidebar widens does not animate pinned bots', () => {
  // At t=0 of the width transition, nav is still rail-width so pinned bots stack vertically.
  const narrowed = makeNav(60, [
    makeEl({ id: 'pinned', left: 0, top: 0, height: 320, rows: stackedPins() }),
    makeEl({ id: 'g1', left: 0, top: 330, height: 34, hasBack: true }),
    makeEl({ id: 'main', left: 0, top: 374, height: 120, hasBack: true }),
  ])
  let state = stepFlow(narrowed, initial(false), null, true)
  assert.equal(state.width, 60)

  // After the transition widens the sidebar, ResizeObserver syncs positions into the horizontal row.
  const widened = makeNav(268, [
    makeEl({ id: 'pinned', left: 0, top: 0, height: 112, rows: rowPins() }),
    makeEl({ id: 'g1', left: 0, top: 122, height: 34, hasBack: true }),
    makeEl({ id: 'main', left: 0, top: 166, height: 120, hasBack: true }),
  ])
  state = syncFlow(widened, state)
  assert.equal(state.width, 268)
  assert.deepEqual(state.places.get('byte'), { left: 92, top: 6, height: 100 })

  // Expanding g1 reveals atlas, grows g1's back, and shifts main down while pinned bots stay still.
  const pins = rowPins()
  const pinnedSection = makeEl({ id: 'pinned', left: 0, top: 0, height: 112, rows: pins })
  const atlas = makeEl({ id: 'atlas', left: 6, top: 34, height: 50 })
  const g1 = makeEl({ id: 'g1', left: 0, top: 122, height: 90, rows: [atlas], hasBack: true })
  const main = makeEl({ id: 'main', left: 0, top: 222, height: 120, hasBack: true })
  stepFlow(makeNav(268, [pinnedSection, g1, main]), state, null, true)

  assert.deepEqual(pinnedSection.animations, [])
  for (const pin of pins) assert.deepEqual(pin.animations, [], pin.dataset.flow)
  assert.deepEqual(g1.animations, [])
  assert.deepEqual(atlas.animations[0].frames, [{ opacity: 0 }, { opacity: 1 }])
  assert.deepEqual(g1.back.animations[0].frames, [{ bottom: '56px' }, { bottom: '0px' }])
  assert.deepEqual(main.animations[0].frames, [{ transform: 'translate(0px, -56px)' }, { transform: 'none' }])
})

test('width change without a prior ResizeObserver callback resets baseline instead of animating', () => {
  const narrowed = makeNav(60, [
    makeEl({ id: 'pinned', left: 0, top: 0, height: 320, rows: stackedPins() }),
    makeEl({ id: 'g1', left: 0, top: 330, height: 34, hasBack: true }),
    makeEl({ id: 'main', left: 0, top: 374, height: 120, hasBack: true }),
  ])
  let state = stepFlow(narrowed, initial(true), null, true)

  // First render after width changed (e.g. mid-transition or PanelResize mount), with mode unchanged.
  const pinsOnResize = rowPins()
  const pinnedOnResize = makeEl({ id: 'pinned', left: 0, top: 0, height: 112, rows: pinsOnResize })
  const g1OnResize = makeEl({ id: 'g1', left: 0, top: 122, height: 34, hasBack: true })
  const mainOnResize = makeEl({ id: 'main', left: 0, top: 166, height: 120, hasBack: true })
  state = stepFlow(makeNav(268, [pinnedOnResize, g1OnResize, mainOnResize]), state, null, true)

  assert.deepEqual(pinnedOnResize.animations, [])
  for (const pin of pinsOnResize) assert.deepEqual(pin.animations, [])
  assert.deepEqual(g1OnResize.animations, [])
  assert.deepEqual(g1OnResize.back.animations, [])
  assert.deepEqual(mainOnResize.animations, [])
  assert.equal(state.width, 268)
  assert.deepEqual(state.places.get('luna'), { left: 180, top: 6, height: 100 })

  // A subsequent group expand animates only the group change, not the pinned bots.
  const pinsAfter = rowPins()
  const pinnedAfter = makeEl({ id: 'pinned', left: 0, top: 0, height: 112, rows: pinsAfter })
  const atlas = makeEl({ id: 'atlas', left: 6, top: 34, height: 50 })
  const g1After = makeEl({ id: 'g1', left: 0, top: 122, height: 90, rows: [atlas], hasBack: true })
  const mainAfter = makeEl({ id: 'main', left: 0, top: 222, height: 120, hasBack: true })
  stepFlow(makeNav(268, [pinnedAfter, g1After, mainAfter]), state, null, true)

  assert.deepEqual(pinnedAfter.animations, [])
  for (const pin of pinsAfter) assert.deepEqual(pin.animations, [])
  assert.deepEqual(atlas.animations[0].frames, [{ opacity: 0 }, { opacity: 1 }])
  assert.deepEqual(g1After.back.animations[0].frames, [{ bottom: '56px' }, { bottom: '0px' }])
  assert.deepEqual(mainAfter.animations[0].frames, [{ transform: 'translate(0px, -56px)' }, { transform: 'none' }])
})

test('normal FLIP behavior glides reordered items, settles landed items, and skips hidden sections', () => {
  const hiddenBefore = makeEl({ id: 'empty', left: 0, top: 120, height: 0 })
  const before = makeNav(268, [
    makeEl({ id: 'pinned', left: 0, top: 0, height: 112, rows: rowPins() }),
    hiddenBefore,
  ])
  const initialState = stepFlow(before, initial(true), null, true)
  assert.equal(initialState.places.has('empty'), false)
  assert.equal(measureFlow(before).has('empty'), false)

  // Reordering byte and luna glides both bots horizontally and fades in a newly visible section.
  const meldbot = makeEl({ id: 'meldbot', left: 4, top: 6, height: 100 })
  const luna = makeEl({ id: 'luna', left: 92, top: 6, height: 100 })
  const byte = makeEl({ id: 'byte', left: 180, top: 6, height: 100 })
  const hiddenNow = makeEl({ id: 'empty', left: 0, top: 120, height: 46 })
  const pinned = makeEl({ id: 'pinned', left: 0, top: 0, height: 112, rows: [meldbot, luna, byte] })
  const reordered = stepFlow(makeNav(268, [pinned, hiddenNow]), initialState, null, true)

  assert.deepEqual(meldbot.animations, [])
  assert.deepEqual(luna.animations[0].frames, [{ transform: 'translate(88px, 0px)' }, { transform: 'none' }])
  assert.deepEqual(byte.animations[0].frames, [{ transform: 'translate(-88px, 0px)' }, { transform: 'none' }])
  assert.equal(byte.animations[0].options.composite, 'add')
  assert.deepEqual(hiddenNow.animations[0].frames, [{ opacity: 0 }, { opacity: 1 }])

  // Landing a dragged item plays its settle animation instead of a translate.
  const dragged = stepFlow(
    makeNav(268, [makeEl({ id: 'pinned', left: 0, top: 0, height: 112, rows: rowPins() })]),
    reordered,
    { kind: 'agent', id: 'luna', x: 180, y: 50, spot: null },
    true,
  )
  const settledLuna = makeEl({ id: 'luna', left: 180, top: 6, height: 100 })
  stepFlow(
    makeNav(268, [makeEl({ id: 'pinned', left: 0, top: 0, height: 112, rows: [settledLuna] })]),
    dragged,
    null,
    true,
  )
  assert.deepEqual(settledLuna.animations[0].frames, [{ scale: '0.97' }, { scale: '1' }])
})
