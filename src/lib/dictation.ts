export function voiceLevel(samples: Float32Array | Int16Array) {
  let sum = 0
  for (const sample of samples) sum += sample * sample
  const rms = Math.sqrt(sum / (samples.length || 1)) / (samples instanceof Int16Array ? 32768 : 1)
  return Math.max(0, Math.min(1, (20 * Math.log10(rms) + 52) / 40))
}

const BAR = 3
const GAP = 3

export function drawWaveform(context: CanvasRenderingContext2D, bars: number[], width: number, height: number) {
  const bar = Math.max(BAR, (width - (bars.length - 1) * GAP) / bars.length)
  context.clearRect(0, 0, width, height)
  for (let i = bars.length - 1, right = width; i >= 0 && right > 0; i--, right -= bar + GAP) {
    const tall = BAR + bars[i] * (height - BAR)
    context.globalAlpha = 0.4 + bars[i] * 0.6
    context.beginPath()
    context.roundRect(right - bar, (height - tall) / 2, bar, tall, BAR / 2)
    context.fill()
  }
}

export function dictationControl() {
  let stop: (() => void) | undefined
  let send = false
  return {
    listen(finish: () => void) {
      stop = finish
      send = false
    },
    stop(andSend = false) {
      if (!stop) return
      const finish = stop
      stop = undefined
      send = andSend
      finish()
    },
    complete(recognized: boolean) {
      stop = undefined
      const submit = recognized && send
      send = false
      return submit
    },
  }
}
