export function levelOf(data: ArrayBuffer) {
  const samples = new Int16Array(data)
  if (!samples.length) return 0
  let energy = 0
  for (const sample of samples) energy += sample * sample
  const rms = Math.sqrt(energy / samples.length) / 32768
  return Math.min(1, Math.sqrt(rms * 5))
}
