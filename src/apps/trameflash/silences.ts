// Détection locale des silences dans une piste audio (V2b) — 100 % hors ligne via OfflineAudioContext.
import type { AudioItem, Project } from './model'
import { uid } from './store'

export interface SilenceZone {
  start: number // s dans la SOURCE
  end: number
}

export interface SilenceParams {
  thresholdDb: number // ex. -45
  minDur: number // s, ex. 0.4
}

export const DEFAULT_SILENCE: SilenceParams = { thresholdDb: -45, minDur: 0.4 }

/** Analyse un AudioBuffer : zones de silence (RMS par fenêtre de 50 ms). */
export function detectSilences(buffer: AudioBuffer, params: SilenceParams = DEFAULT_SILENCE): SilenceZone[] {
  const data = buffer.getChannelData(0)
  const win = Math.floor(buffer.sampleRate * 0.05)
  const thresh = Math.pow(10, params.thresholdDb / 20)
  const zones: SilenceZone[] = []
  let inSilence = false
  let start = 0
  for (let i = 0; i + win <= data.length; i += win) {
    let sum = 0
    for (let j = i; j < i + win; j++) sum += data[j] * data[j]
    const rms = Math.sqrt(sum / win)
    const t = i / buffer.sampleRate
    if (rms < thresh && !inSilence) { inSilence = true; start = t }
    if (rms >= thresh && inSilence) {
      inSilence = false
      if (t - start >= params.minDur) zones.push({ start, end: t })
    }
  }
  if (inSilence && buffer.duration - start >= params.minDur) zones.push({ start, end: buffer.duration })
  // fusion des zones séparées par < 0.15 s
  const merged: SilenceZone[] = []
  for (const z of zones) {
    const last = merged[merged.length - 1]
    if (last && z.start - last.end < 0.15) last.end = z.end
    else merged.push({ ...z })
  }
  return merged
}

/**
 * Applique les coupes de silences sur une piste audio : l'item est remplacé par les segments
 * conservés posés bout à bout depuis son début ; tout ce qui suit est décalé (ripple) du delta.
 * Retourne le nouveau projet (ou null si rien à couper).
 */
export function applySilenceCut(p: Project, itemId: string, zonesToCut: SilenceZone[]): Project | null {
  const item = p.audio.find((a) => a.id === itemId)
  if (!item) return null
  const cuts = zonesToCut
    .map((z) => ({ start: Math.max(item.in, z.start), end: Math.min(item.in + item.dur, z.end) }))
    .filter((z) => z.end - z.start > 0.05)
    .sort((a, b) => a.start - b.start)
  if (!cuts.length) return null
  // segments conservés (dans la source)
  const segments: { in: number; dur: number }[] = []
  let cursor = item.in
  for (const c of cuts) {
    if (c.start > cursor) segments.push({ in: cursor, dur: c.start - cursor })
    cursor = Math.max(cursor, c.end)
  }
  if (cursor < item.in + item.dur) segments.push({ in: cursor, dur: item.in + item.dur - cursor })
  if (!segments.length) return null
  const newDur = segments.reduce((a, s) => a + s.dur, 0)
  const delta = item.dur - newDur
  const newItems: AudioItem[] = segments.map((s) => ({ ...item, id: uid(), in: s.in, dur: s.dur }))
  // replacement : l'item est retiré, les segments sont posés à item.start ; la suite est décalée de -delta
  const audio = p.audio.filter((a) => a.id !== itemId)
  const placed = newItems.map((n, i) => ({ ...n, start: item.start + segments.slice(0, i).reduce((a, s) => a + s.dur, 0) }))
  const shiftAfter = (start: number): number => (start >= item.start + item.dur ? start - delta : start)
  return {
    ...p,
    audio: [...audio.map((a) => ({ ...a, start: a.start >= item.start + item.dur ? shiftAfter(a.start) : a.start })), ...placed]
      .sort((a, b) => a.start - b.start),
    clips: p.clips.map((c) => ({ ...c, start: shiftAfter(c.start) })),
    titles: p.titles.map((t) => ({ ...t, start: shiftAfter(t.start) })),
    subtitles: p.subtitles.map((t) => ({ ...t, start: shiftAfter(t.start) })),
    updatedAt: Date.now()
  }
}
