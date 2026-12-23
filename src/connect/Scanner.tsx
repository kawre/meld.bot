import { useEffect, useEffectEvent, useRef, useState } from 'react'

type Props = {
  /** Treść kodu przed kamerą; ten sam kod wraca dopiero po chwili. */
  onText(text: string): void
  /** Kamery nie ma albo nie wolno jej użyć. */
  onProblem(message: string): void
}

const PAUSE = 150
/** Po tylu ms próbujemy ponownie z tym samym kodem, np. gdy serwer nie odpowiedział. */
const AGAIN = 4000
/** Większy obraz nie pomaga w czytaniu, a trwa dłużej. */
const SIDE = 640

/** Czyta kod QR z kamery. Obraz nie opuszcza tego okna. */
export function Scanner({ onText, onProblem }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const found = useEffectEvent(onText)
  const failed = useEffectEvent(onProblem)

  useEffect(() => {
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let gone = false
    let last = { text: '', at: 0 }
    const canvas = new OffscreenCanvas(SIDE, SIDE)
    const context = canvas.getContext('2d', { willReadFrequently: true })!

    async function start() {
      const [{ default: decode }, camera] = await Promise.all([
        import('qr/decode.js'),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }),
      ])
      stream = camera
      if (gone) return stop()
      const element = video.current!
      element.srcObject = camera
      await element.play()
      if (gone) return
      setReady(true)
      const look = () => {
        // Tylko widoczny, środkowy kwadrat.
        const side = Math.min(element.videoWidth, element.videoHeight)
        context.drawImage(element, (element.videoWidth - side) / 2, (element.videoHeight - side) / 2, side, side, 0, 0, SIDE, SIDE)
        let text = ''
        try {
          text = decode(context.getImageData(0, 0, SIDE, SIDE))
        } catch {
          // W tej klatce nie ma czytelnego kodu.
        }
        if (text && (text !== last.text || Date.now() - last.at > AGAIN)) {
          last = { text, at: Date.now() }
          found(text)
        }
        timer = setTimeout(look, PAUSE)
      }
      look()
    }
    function stop() {
      clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }

    start().catch(({ name }: Error) => {
      stop()
      if (gone) return
      failed(
        name === 'NotFoundError'
          ? 'Ten komputer nie ma kamery. Wpisz dane ręcznie.'
          : name === 'NotAllowedError'
            ? 'System nie pozwala Meldbotowi użyć kamery. Zmień to w ustawieniach prywatności albo wpisz dane ręcznie.'
            : 'Nie udało się włączyć kamery. Może używa jej inny program. Wpisz dane ręcznie.',
      )
    })
    return () => {
      gone = true
      stop()
    }
  }, [])

  return (
    <div className="scanner" data-ready={ready}>
      <video ref={video} muted playsInline aria-label="Podgląd z kamery" />
    </div>
  )
}
