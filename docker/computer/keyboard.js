import { setTimeout as wait } from 'node:timers/promises'

const SETTLE = 150
const REUSE = 1500
const isPlain = (sign) => /^[\n\t\x20-\x7e]$/.test(sign)

export function spareKeys(map) {
  return [...map.matchAll(/^keycode +(\d+) =(.*)$/gm)]
    .filter(([, , signs]) => signs.trim().split(/\s+/).every((sign) => sign === '' || sign === 'NoSymbol'))
    .map(([, code]) => code)
}

const symbol = (sign) => (sign ? `U${sign.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}` : 'NoSymbol')

export function createKeyboard({ run, settle = SETTLE, reuse = REUSE }) {
  const places = new Map()
  let spare

  async function give(signs) {
    for (const sign of signs) {
      const place = places.get(sign)
      if (place && places.delete(sign)) places.set(sign, place)
    }
    const missing = signs.filter((sign) => !places.has(sign))
    if (missing.length === 0) return
    await wait(missing.length > spare.length ? reuse : settle)
    const changed = new Set()
    for (const sign of missing) {
      let place = spare.pop()
      if (!place) {
        const old = [...places.keys()].find((one) => !signs.includes(one))
        place = places.get(old)
        places.delete(old)
      }
      place.key.signs[place.level] = sign
      places.set(sign, place)
      changed.add(place.key)
    }
    try {
      await run('xmodmap', ['-'], [...changed].map(({ code, signs }) => `keycode ${code} = ${signs.map(symbol).join(' ')}\n`).join(''))
    } catch (error) {
      for (const sign of missing) {
        spare.push(places.get(sign))
        places.delete(sign)
      }
      throw error
    }
    await wait(settle)
  }

  return async function type(text) {
    const signs = [...text]
    if (!spare && !signs.every(isPlain)) {
      const keys = spareKeys((await run('xmodmap', ['-pke'])).toString()).map((code) => ({ code, signs: [undefined, undefined] }))
      spare = [1, 0].flatMap((level) => keys.map((key) => ({ key, level })))
      if (spare.length === 0) {
        spare = undefined
        throw new Error('The keyboard has no spare keys')
      }
    }
    const most = spare ? spare.length + places.size : 0
    let part = ''
    let special = new Set()
    const flush = async () => {
      await give([...special])
      if (part) await run('xdotool', ['type', '--delay', '8', '--file', '-'], part)
      part = ''
      special = new Set()
    }
    for (const sign of signs) {
      if (!isPlain(sign) && !special.has(sign)) {
        if (special.size === most) await flush()
        special.add(sign)
      }
      part += sign
    }
    await flush()
  }
}
