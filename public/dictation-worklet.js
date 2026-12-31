const SIZE = 2048

class Tap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.sound = new Float32Array(SIZE)
    this.filled = 0
  }

  process([[sound]]) {
    if (!sound) return true
    if (this.filled + sound.length > SIZE) {
      this.port.postMessage(this.sound.slice(0, this.filled))
      this.filled = 0
    }
    this.sound.set(sound, this.filled)
    this.filled += sound.length
    return true
  }
}

registerProcessor('dictation-tap', Tap)
