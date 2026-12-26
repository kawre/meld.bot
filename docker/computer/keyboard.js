import { setTimeout as wait } from 'node:timers/promises'

const SETTLE = 150
const isPlain = (sign) => /^[\n\t\x20-\x7e]$/.test(sign)

export function spareKeys(map) {
  return [...map.matchAll(/^keycode +(\d+) =(.*)$/gm)]
    .filter(([, , signs]) => signs.trim().split(/\s+/).every((sign) => sign === '' || sign === 'NoSymbol' || sign.startsWith('XF86')))
    .map(([, code]) => code)
}

export function createKeyboard({ run, settle = SETTLE }) {
  const keys = new Map()
  let spare

  async function give(signs) {
    const missing = signs.filter((sign) => !keys.has(sign))
    if (missing.length === 0) return
    await wait(settle)
    const lines = missing.map((sign) => {
      let key = spare.pop()
      if (!key) {
        const [old] = [...keys.keys()].filter((one) => !signs.includes(one))
        key = keys.get(old)
        keys.delete(old)
      }
      keys.set(sign, key)
      return `keycode ${key} = U${sign.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}\n`
    })
    try {
      await run('xmodmap', ['-'], lines.join(''))
    } catch (error) {
      for (const sign of missing) {
        spare.push(keys.get(sign))
        keys.delete(sign)
      }
      throw error
    }
    await wait(settle)
  }

  return async function type(text) {
    const signs = [...text]
    if (!spare && !signs.every(isPlain)) {
      spare = spareKeys((await run('xmodmap', ['-pke'])).toString())
      if (spare.length === 0) {
        spare = undefined
        throw new Error('The keyboard has no spare keys')
      }
    }
    const most = spare ? spare.length + keys.size : 0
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
