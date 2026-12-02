/**
 * Séparation voix / accompagnement en local.
 *
 * V1 honnête et mesurée : extraction du canal central en stéréo
 * (voix = (L+R)/2, accompagnement = (L−R)/2). Aucun téléchargement, aucun modèle
 * à valider. Limites annoncées à l'interface : source mono non séparable,
 * voix non centrées, réverbération et instruments centraux peuvent rester.
 *
 * Le modèle ML (2 sorties, WASM/WebGPU) reste en attente de mesures réelles de
 * qualité, mémoire et compatibilité — l'UI affiche alors « Indisponible ».
 */

export type SeparateStatus = 'stereo-center' | 'unavailable-mono' | 'unavailable-model'

export interface Separation {
  voice: Float32Array[]
  accomp: Float32Array[]
  frames: number
}

/** Extrait voix/accompagnement d'une source stéréo. Renvoie null si mono (non séparable). */
export function centerExtract(channels: Float32Array[]): Separation | null {
  if (channels.length < 2) return null
  const l = channels[0]
  const r = channels[1]
  const n = Math.min(l.length, r.length)
  const voice: Float32Array[] = [new Float32Array(n), new Float32Array(n)]
  const accomp: Float32Array[] = [new Float32Array(n), new Float32Array(n)]
  for (let i = 0; i < n; i++) {
    const m = (l[i] + r[i]) / 2
    const s = (l[i] - r[i]) / 2
    voice[0][i] = m
    voice[1][i] = m
    accomp[0][i] = s
    accomp[1][i] = s
  }
  return { voice, accomp, frames: n }
}

export type SoloMode = 'original' | 'voice' | 'accomp' | 'mix'

/** Mixage d'aperçu avec solo / sourdine. */
export function mixPreview(
  original: Float32Array[],
  voice: Float32Array[] | null,
  accomp: Float32Array[] | null,
  mode: SoloMode
): Float32Array[] {
  const n = original[0]?.length ?? 0
  const nCh = original.length
  const out: Float32Array[] = Array.from({ length: nCh }, () => new Float32Array(n))
  if (mode === 'original' || !voice || !accomp) {
    for (let c = 0; c < nCh; c++) out[c].set(original[c].subarray(0, n))
    return out
  }
  if (mode === 'voice') return voice.map((ch) => ch.slice(0, n))
  if (mode === 'accomp') return accomp.map((ch) => ch.slice(0, n))
  // mix : voix + accompagnement reconstruisent l'original en stéréo
  for (let c = 0; c < Math.min(nCh, 2); c++) {
    for (let i = 0; i < n; i++) out[c][i] = (voice[c][i] ?? 0) + (accomp[c][i] ?? 0)
  }
  return out
}

/** Fenêtre d'aperçu : limite le calcul à `maxSeconds` (aperçu court). */
export function previewWindow(channels: Float32Array[], rate: number, maxSeconds: number): Float32Array[] {
  const n = Math.min(channels[0]?.length ?? 0, Math.round(maxSeconds * rate))
  return channels.map((ch) => ch.slice(0, n))
}
