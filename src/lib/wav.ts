const HEADER = 44

export function toWav(samples: Float32Array, rate: number) {
  const wav = new DataView(new ArrayBuffer(HEADER + samples.length * 2))
  const write = (at: number, text: string) => [...text].forEach((sign, index) => wav.setUint8(at + index, sign.charCodeAt(0)))
  write(0, 'RIFF')
  wav.setUint32(4, wav.byteLength - 8, true)
  write(8, 'WAVEfmt ')
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true)
  wav.setUint16(22, 1, true)
  wav.setUint32(24, rate, true)
  wav.setUint32(28, rate * 2, true)
  wav.setUint16(32, 2, true)
  wav.setUint16(34, 16, true)
  write(36, 'data')
  wav.setUint32(40, samples.length * 2, true)
  samples.forEach((sample, index) => {
    const level = Math.max(-1, Math.min(1, sample))
    wav.setInt16(HEADER + index * 2, Math.round(level * (level < 0 ? 0x8000 : 0x7fff)), true)
  })
  return wav.buffer
}

export const RATE = 16_000

export const addSpoken = (text: string, heard: string) => (text && !/\s$/.test(text) ? `${text} ` : text) + heard
export const dropSpoken = (text: string, heard: string) => (heard && text.endsWith(heard) ? text.slice(0, -heard.length).replace(/ $/, '') : text)
