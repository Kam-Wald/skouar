/** Traitements simples appliqués au PCM (aperçu voix) — purs et testables. */

export function applyGainDb(channels: Float32Array[], db: number): Float32Array[] {
  const g = Math.pow(10, db / 20)
  return channels.map((ch) => {
    const out = new Float32Array(ch.length)
    for (let i = 0; i < ch.length; i++) out[i] = ch[i] * g
    return out
  })
}

/** Filtre passe-haut one-pole, fréquence de coupure en Hz. */
export function highPass(channels: Float32Array[], rate: number, cutoffHz: number): Float32Array[] {
  const rc = 1 / (2 * Math.PI * cutoffHz)
  const dt = 1 / rate
  const a = rc / (rc + dt)
  return channels.map((ch) => {
    const out = new Float32Array(ch.length)
    let y = 0
    let xPrev = 0
    for (let i = 0; i < ch.length; i++) {
      y = a * (y + ch[i] - xPrev)
      xPrev = ch[i]
      out[i] = y
    }
    return out
  })
}
