export function voiceLevel(samples: Float32Array | Int16Array) {
  let sum = 0
  for (const sample of samples) sum += sample * sample
  const rms = Math.sqrt(sum / (samples.length || 1)) / (samples instanceof Int16Array ? 32768 : 1)
  return Math.max(0, Math.min(1, (20 * Math.log10(rms) + 52) / 40))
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
