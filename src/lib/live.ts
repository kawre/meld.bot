const PAUSE = 2000
/** The server speaks up every 15 s; a longer silence is a broken connection. */
const SILENCE = 25_000

export function followLive<T>(open: (signal: AbortSignal, onSign: () => void) => AsyncGenerator<T>, onEvent: (event: T) => void, onLost: (problem?: Error) => void) {
  let link: AbortController | undefined
  let timer: ReturnType<typeof setTimeout>
  let over = false
  async function follow() {
    const controller = new AbortController()
    link = controller
    let problem: Error | undefined
    let lastSign = Date.now()
    const guard = setInterval(() => Date.now() - lastSign > SILENCE && controller.abort(), 5000)
    try {
      for await (const event of open(controller.signal, () => (lastSign = Date.now()))) {
        if (over) return
        onEvent(event)
      }
    } catch (error) {
      problem = error as Error
    } finally {
      clearInterval(guard)
      controller.abort()
    }
    if (over) return
    onLost(problem)
    timer = setTimeout(follow, PAUSE)
  }
  void follow()
  return () => {
    over = true
    clearTimeout(timer)
    link?.abort()
  }
}
