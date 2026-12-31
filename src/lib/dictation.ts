export function voiceLevel(samples: Float32Array | Int16Array) {
  let sum = 0
  for (const sample of samples) sum += sample * sample
  const rms = Math.sqrt(sum / (samples.length || 1)) / (samples instanceof Int16Array ? 32768 : 1)
  return Math.max(0, Math.min(1, (20 * Math.log10(rms) + 50) / 47))
}

export const WAVE = { bar: 2, gap: 2, step: 60, rest: 0.55 }
const PITCH = WAVE.bar + WAVE.gap

export const nextBar = (bars: number[], level: number) => Math.max(level, (bars.at(-1) ?? 0) * WAVE.rest)
export const waveHeight = (level: number, height: number) => WAVE.bar + level ** 1.8 * (height - WAVE.bar)
export const waveOpacity = (level: number) => 0.25 + 0.65 * Math.min(1, level * 1.4)

export function drawWaveform(context: CanvasRenderingContext2D, bars: number[], width: number, height: number, entered = 1, pixel = 1) {
  context.clearRect(0, 0, width, height)
  const late = Math.round((1 - entered) * PITCH * pixel) / pixel
  for (let age = 0, left = width - WAVE.bar + late; left > -WAVE.bar; age++, left -= PITCH) {
    const level = (bars[bars.length - 1 - age] ?? 0) * (age === 0 ? entered : 1)
    const tall = waveHeight(level, height)
    context.globalAlpha = waveOpacity(level)
    context.beginPath()
    context.roundRect(left, (height - tall) / 2, WAVE.bar, tall, WAVE.bar / 2)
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
