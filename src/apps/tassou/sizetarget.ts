export interface SizeSearchResult {
  blob: Blob
  /** meilleure qualité (0..1) retenue */
  quality: number
  trials: number
  /** true si une sortie respecte strictement la limite « moins de » */
  reached: boolean
}

export interface SizeSearchOptions {
  minQ?: number
  maxQ?: number
  maxTrials?: number
}

export const DEFAULT_MAX_TRIALS = 8

/**
 * Recherche binaire sur la qualité (paramètre ordonné) pour approcher une taille cible.
 * Garde la meilleure sortie conforme parmi les essais ; sinon la plus petite essayée.
 */
export async function searchSizeTarget(
  limitBytes: number,
  encode: (quality: number) => Promise<Blob>,
  opts: SizeSearchOptions = {}
): Promise<SizeSearchResult> {
  const minQ = opts.minQ ?? 0.05
  const maxQ = opts.maxQ ?? 0.95
  const maxTrials = opts.maxTrials ?? DEFAULT_MAX_TRIALS
  let lo = minQ
  let hi = maxQ
  let best: { blob: Blob; quality: number } | null = null
  let bestUnder: { blob: Blob; quality: number } | null = null
  let trials = 0
  let q = (lo + hi) / 2
  while (trials < maxTrials) {
    q = Math.round(((lo + hi) / 2) * 1000) / 1000
    const blob = await encode(q)
    trials++
    if (!best || blob.size < best.blob.size) best = { blob, quality: q }
    if (blob.size < limitBytes && (!bestUnder || blob.size < bestUnder.blob.size || q > bestUnder.quality)) bestUnder = { blob, quality: q }
    if (blob.size < limitBytes) lo = q
    else hi = q
    if (hi - lo < 0.02) break
  }
  if (bestUnder) return { blob: bestUnder.blob, quality: bestUnder.quality, trials, reached: true }
  return { blob: best!.blob, quality: best!.quality, trials, reached: false }
}
