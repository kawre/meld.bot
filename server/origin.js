export function serverOrigin({ MELDBOT_HTTPS_URL, MELDBOT_URL }) {
  for (const address of [MELDBOT_HTTPS_URL, MELDBOT_URL]) {
    if (!address?.trim()) continue
    const text = address.trim()
    const url = URL.parse(text.includes('://') ? text : `https://${text}`)
    if (!url || url.username || url.password) continue
    if (url.protocol === 'https:' || (address === MELDBOT_URL && url.protocol === 'http:')) return url.origin
  }
}
