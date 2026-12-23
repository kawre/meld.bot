import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { t } from '../i18n'

type Props = {
  /** The content of the code, once for each new code in front of the camera. */
  onText(text: string): void
  /** There is no camera or it may not be used. */
  onProblem(message: string): void
}

const PAUSE = 150
/** A larger image does not help reading and takes longer. */
const SIDE = 640

/** Reads a QR code from the camera. The image never leaves this window. */
export function Scanner({ onText, onProblem }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const found = useEffectEvent(onText)
  const failed = useEffectEvent(onProblem)

  useEffect(() => {
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let gone = false
    let last = ''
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
        // Only the visible, central square.
        const side = Math.min(element.videoWidth, element.videoHeight)
        context.drawImage(element, (element.videoWidth - side) / 2, (element.videoHeight - side) / 2, side, side, 0, 0, SIDE, SIDE)
        let text = ''
        try {
          text = decode(context.getImageData(0, 0, SIDE, SIDE))
        } catch {
          // There is no readable code in this frame.
        }
        if (text && text !== last) {
          last = text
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
          ? t('This computer has no camera. Enter the details by hand.')
          : name === 'NotAllowedError'
            ? t('The system does not let Meldbot use the camera. Change that in the privacy settings or enter the details by hand.')
            : t('Could not turn on the camera. Another program may be using it. Enter the details by hand.'),
      )
    })
    return () => {
      gone = true
      stop()
    }
  }, [])

  return (
    <div className="scanner" data-ready={ready}>
      <video ref={video} muted playsInline aria-label={t('Camera preview')} />
    </div>
  )
}
