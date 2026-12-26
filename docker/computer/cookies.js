const READ_MS = 1200

export const COOKIE_NOTE = 'A cookie window covers this page. You can read what is under it, but the user who watches this screen cannot, so close it before you continue. Refuse optional cookies or keep only the necessary ones; accept them all only when nothing else closes it. Do not pay or sign up to close it. If it stays after 2 tries, continue without closing it.'

export function findCookieWindow() {
  const about = /cookie|ciastecz/i
  const frames = /cookie|consent|sp_message|privacy-mgmt|didomi|onetrust|trustarc|cmp/i
  const answers = /accept|agree|allow|reject|refuse|decline|deny|necessary|essential|got it|\bok\b|akcept|zgadzam|zgod|zezw|odrzu|odm\u00f3w|niezb\u0119dn|rozumiem|zamknij|przejd\u017a|ustawienia|settings|akzeptier|ablehn|zustimm|accepter|refuser|aceptar|rechazar/i
  const buttons = 'button, [role="button"], a:not([href]), a[href^="#"], a[href^="javascript:"], input[type="button"], input[type="submit"]'
  const parent = (element) => element.assignedSlot ?? element.parentElement ?? element.getRootNode().host ?? null
  const top = (x, y) => {
    let element = document.elementFromPoint(x, y)
    while (element?.shadowRoot) {
      const inner = element.shadowRoot.elementFromPoint(x, y)
      if (!inner || inner === element) break
      element = inner
    }
    return element
  }
  const floats = (element) => getComputedStyle(element).position === 'fixed' || element.matches('dialog[open], [aria-modal="true"]')
  const large = (element) => {
    const { width, height } = element.getBoundingClientRect()
    return Math.min(width, innerWidth) * Math.min(height, innerHeight) > innerWidth * innerHeight * 0.05
  }
  const named = (element) => element.tagName === 'IFRAME'
    ? frames.test(`${element.src} ${element.title} ${element.id} ${element.name}`)
    : element.tagName.includes('-') && !element.shadowRoot && !element.innerText && /cookie|consent/i.test(`${element.tagName} ${element.id}`)
  const asks = (element) => {
    const parts = element.shadowRoot ? [...element.shadowRoot.children, element] : [element]
    return parts.some((part) => about.test(part.innerText ?? '')) &&
      parts.flatMap((part) => [part, ...part.querySelectorAll('*')])
        .some((one) => one.matches(buttons) && one.checkVisibility() && answers.test(`${one.innerText || one.value || ''} ${one.getAttribute('aria-label') ?? ''}`))
  }
  const seen = new Set()
  for (let row = 0; row < 10; row++) {
    for (let column = 0; column < 8; column++) {
      const hit = top(innerWidth * (column + 0.5) / 8, innerHeight * (row + 0.5) / 10)
      const opaque = hit && !seen.has(hit) && large(hit) && named(hit)
      for (let element = hit; element && (opaque || !seen.has(element)); element = parent(element)) {
        seen.add(element)
        if (floats(element) && large(element) && (opaque || asks(element))) return true
      }
    }
  }
  return false
}

export function createCookies({ timeout = READ_MS } = {}) {
  const told = new WeakMap()

  return async function covered(page) {
    let timer
    const late = new Promise((resolve) => (timer = setTimeout(resolve, timeout)))
    const read = async () => {
      const document = await page.evaluate(() => String(performance.timeOrigin))
      if (told.get(page) === document || !await page.evaluate(findCookieWindow)) return false
      return document
    }
    try {
      const document = await Promise.race([read(), late])
      if (!document) return false
      told.set(page, document)
      return true
    } catch {
      return false
    } finally {
      clearTimeout(timer)
    }
  }
}
