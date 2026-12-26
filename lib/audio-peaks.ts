export const PEAK_BARS = 128

/**
 * Same peak shape as lib/upload-client.ts computePeaksFromBuffer:
 * `bars` blocks over the first channel, normalized to the loudest block and
 * rounded to three decimals.
 */
export function computePeaksFromSamples(
  samples: ArrayLike<number>,
  bars = PEAK_BARS,
): number[] | null {
  try {
    if (!samples || samples.length === 0) return null
    const length = samples.length
    const block = Math.floor(length / bars) || 1
    const stride = Math.max(1, Math.floor(block / 200))
    const peaks: number[] = []
    for (let i = 0; i < bars; i++) {
      let max = 0
      const start = i * block
      const end = Math.min(start + block, length)
      for (let j = start; j < end; j += stride) {
        const value = Math.abs(samples[j])
        if (value > max) max = value
      }
      peaks.push(max)
    }
    const loudest = Math.max(...peaks)
    return loudest > 0 ? peaks.map(p => Math.round((p / loudest) * 1000) / 1000) : peaks
  } catch {
    return null
  }
}

export function computePeaksFromFloat32Buffer(buffer: Buffer, bars = PEAK_BARS): number[] | null {
  if (!buffer || buffer.length < 4) return null
  const bytes = new Uint8Array(buffer.length)
  bytes.set(buffer)
  const samples = new Float32Array(bytes.buffer, 0, Math.floor(bytes.length / 4))
  return computePeaksFromSamples(samples, bars)
}
