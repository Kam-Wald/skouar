export interface Peaks {
  min: number
  max: number
}

export interface Waveform {
  /** nombre d'images (frames) */
  length: number
  /** niveaux du plus fin (index 0) au plus grossier ; chaque niveau a 2x moins de seaux */
  levels: Peaks[][]
}

function mixdown(channels: Float32Array[]): Float32Array {
  const n = channels[0]?.length ?? 0
  if (channels.length <= 1) return channels[0] ?? new Float32Array(0)
  const out = new Float32Array(n)
  for (const ch of channels) {
    for (let i = 0; i < n; i++) out[i] += ch[i] / channels.length
  }
  return out
}

function peaksOf(data: Float32Array, buckets: number): Peaks[] {
  const n = data.length
  const out: Peaks[] = new Array(buckets)
  if (!n) {
    for (let b = 0; b < buckets; b++) out[b] = { min: 0, max: 0 }
    return out
  }
  const size = n / buckets
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor(b * size)
    const to = Math.min(n, Math.max(from + 1, Math.ceil((b + 1) * size)))
    let mn = Infinity
    let mx = -Infinity
    for (let i = from; i < to; i++) {
      const v = data[i]
      if (v < mn) mn = v
      if (v > mx) mx = v
    }
    out[b] = { min: mn, max: mx }
  }
  return out
}

/** Construit une pyramide de niveaux : level 0 = baseBuckets seaux, puis /2 à chaque niveau. */
export function buildWaveform(channels: Float32Array[], baseBuckets = 8192): Waveform {
  const data = mixdown(channels)
  const n = data.length
  const levels: Peaks[][] = []
  let buckets = Math.max(1, Math.min(n, baseBuckets))
  const chain: Peaks[][] = []
  do {
    chain.push(peaksOf(data, buckets))
    buckets = Math.max(1, Math.floor(buckets / 2))
  } while (buckets < chain[chain.length - 1].length && chain.length < 40)
  levels.push(...chain)
  return { length: n, levels }
}

/**
 * Renvoie `width` seaux couvrant [startFrame, endFrame) en choisissant le niveau
 * le plus fin dont la résolution reste suffisante pour l'affichage.
 */
export function peaksFor(w: Waveform, startFrame: number, endFrame: number, width: number): Peaks[] {
  const span = Math.max(1, endFrame - startFrame)
  let level = 0
  while (level < w.levels.length - 1 && span / Math.pow(2, level) > width) level++
  const src = w.levels[level]
  const bucketFrames = w.length / src.length
  const out: Peaks[] = new Array(width)
  for (let x = 0; x < width; x++) {
    const f0 = startFrame + (span * x) / width
    const f1 = startFrame + (span * (x + 1)) / width
    const b0 = Math.max(0, Math.floor(f0 / bucketFrames))
    const b1 = Math.min(src.length - 1, Math.floor((f1 - 1) / bucketFrames))
    let mn = Infinity
    let mx = -Infinity
    for (let b = b0; b <= b1; b++) {
      if (src[b].min < mn) mn = src[b].min
      if (src[b].max > mx) mx = src[b].max
    }
    out[x] = mn === Infinity ? { min: 0, max: 0 } : { min: mn, max: mx }
  }
  return out
}
