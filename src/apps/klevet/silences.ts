export interface PauseParams {
  /** seuil sonore linéaire (amplitude RMS) sous lequel on considère le silence */
  threshold: number
  /** durée minimale d'une pause (s) */
  minPause: number
  /** durée conservée au début de chaque pause (s) */
  keep: number
}

export const DEFAULT_PAUSE_PARAMS: PauseParams = { threshold: 0.02, minPause: 0.4, keep: 0.15 }

export interface Pause {
  start: number
  end: number
}

export interface Cut {
  from: number
  to: number
}

/** Détecte les pauses : blocs de 10 ms dont le RMS est sous le seuil, runs ≥ minPause. */
export function detectPauses(channels: Float32Array[], rate: number, p: PauseParams): Pause[] {
  const n = channels[0]?.length ?? 0
  if (!n || !rate) return []
  const block = Math.max(1, Math.round(rate * 0.01))
  const nBlocks = Math.ceil(n / block)
  const silent: boolean[] = new Array(nBlocks).fill(false)
  for (let b = 0; b < nBlocks; b++) {
    let sum = 0
    let count = 0
    for (const ch of channels) {
      const from = b * block
      const to = Math.min(n, from + block)
      for (let i = from; i < to; i++) {
        sum += ch[i] * ch[i]
        count++
      }
    }
    if (count > 0 && Math.sqrt(sum / count) < p.threshold) silent[b] = true
  }
  const pauses: Pause[] = []
  let b = 0
  while (b < nBlocks) {
    if (!silent[b]) {
      b++
      continue
    }
    let e = b
    while (e < nBlocks && silent[e]) e++
    const start = (b * block) / rate
    const end = (Math.min(n, e * block)) / rate
    if (end - start >= p.minPause) pauses.push({ start, end })
    b = e
  }
  return pauses
}

/** Pour chaque pause, on retire [start + keep, end). */
export function planCuts(pauses: Pause[], keep: number): Cut[] {
  const cuts: Cut[] = []
  for (const p of pauses) {
    const from = p.start + keep
    const to = p.end
    if (to - from >= 0.02) cuts.push({ from, to })
  }
  return cuts
}

export interface Shortened {
  channels: Float32Array[]
  frames: number
  /** temps montage raccourci pour un temps d'origine donné */
  map: (t: number) => number
  newDuration: number
}

/** Applique les coupures au PCM ; map() convertit un temps d'origine en temps raccourci. */
export function applyCuts(channels: Float32Array[], rate: number, cuts: Cut[]): Shortened {
  const n = channels[0]?.length ?? 0
  // les coupures sont en secondes : conversion en échantillons
  const sorted = [...cuts]
    .map((c) => ({ from: Math.round(c.from * rate), to: Math.round(c.to * rate) }))
    .sort((a, b) => a.from - b.from)
  const kept: { from: number; to: number }[] = []
  let cursor = 0
  for (const c of sorted) {
    const from = Math.max(cursor, Math.min(c.from, n))
    const to = Math.max(from, Math.min(c.to, n))
    if (from > cursor) kept.push({ from: cursor, to: from })
    cursor = Math.max(cursor, to)
  }
  if (cursor < n) kept.push({ from: cursor, to: n })
  const newLen = kept.reduce((a, k) => a + (k.to - k.from), 0)
  const out = channels.map((ch) => new Float32Array(newLen))
  let o = 0
  for (const k of kept) {
    for (let i = 0; i < out.length; i++) out[i].set(channels[i].subarray(k.from, k.to), o)
    o += k.to - k.from
  }
  const map = (t: number): number => {
    let removed = 0
    for (const c of cuts) {
      if (t >= c.to) removed += c.to - c.from
      else if (t > c.from) {
        removed += t - c.from
        break
      }
    }
    return Math.max(0, t - removed)
  }
  return { channels: out, frames: newLen, map, newDuration: newLen / rate }
}

export function rmsOf(channels: Float32Array[]): number {
  let sum = 0
  let count = 0
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      sum += ch[i] * ch[i]
      count++
    }
  }
  return count ? Math.sqrt(sum / count) : 0
}

/** Gain de compensation (dB, borné ±12) pour comparer à niveau rapproché — écoute uniquement. */
export function matchGainDb(orig: Float32Array[], proc: Float32Array[]): number {
  const a = rmsOf(orig)
  const b = rmsOf(proc)
  if (!a || !b) return 0
  return Math.max(-12, Math.min(12, 20 * Math.log10(a / b)))
}
