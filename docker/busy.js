// Run inside the server's container before an update: waits until no agent is writing.
// usage: node docker/busy.js SECONDS   (exit code 75: they still are)
const { MELDBOT_PASSWORD = '', PORT = 5173 } = process.env
const until = Date.now() + Number(process.argv[2] ?? 0) * 1000

/** Replies in progress, from the first event any device gets after connecting. */
async function count() {
  const gone = new AbortController()
  const response = await fetch(`http://127.0.0.1:${PORT}/api/events`, {
    headers: { authorization: `Bearer ${encodeURIComponent(MELDBOT_PASSWORD)}` },
    signal: AbortSignal.any([gone.signal, AbortSignal.timeout(10_000)]),
  })
  if (!response.ok) throw new Error(`The server answered ${response.status}`)
  let text = ''
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    text += chunk
    if (text.includes('\n\n')) break
  }
  gone.abort()
  return Object.keys(JSON.parse(text.slice(text.indexOf('data:') + 5, text.indexOf('\n\n'))).turns ?? {}).length
}

for (let told = false; (await count()) > 0; told = true) {
  if (Date.now() >= until) process.exit(75)
  if (!told) console.log('Agents are writing. Waiting until they finish.')
  await new Promise((resolve) => setTimeout(resolve, 2000))
}
process.exit()
