import { clamp, type Marker, type Segment } from './model'

export interface EditSegment extends Segment {
  gainDb?: number
  fadeIn?: number
  fadeOut?: number
}

export interface EditState {
  segments: EditSegment[]
  markers: Marker[]
}

export interface Selection {
  start: number
  end: number
}

export const MIN_SEL = 0.01

export function normalizeSel(sel: Selection, dur: number): Selection {
  const start = clamp(Math.min(sel.start, sel.end), 0, dur)
  const end = clamp(Math.max(sel.start, sel.end), 0, dur)
  return { start, end: Math.max(end, start + MIN_SEL) }
}

export function montageDuration(segs: Segment[]): number {
  return segs.reduce((a, s) => a + s.duration, 0)
}

export function segmentOffsets(segs: Segment[]): number[] {
  const out: number[] = []
  let t = 0
  for (const s of segs) {
    out.push(t)
    t += s.duration
  }
  return out
}

export function segmentIndexAt(segs: Segment[], t: number): number {
  const offs = segmentOffsets(segs)
  for (let i = offs.length - 1; i >= 0; i--) if (t >= offs[i] - 1e-9) return i
  return 0
}

export function mapMontageToSource(segs: Segment[], t: number): { segIndex: number; sourceId: string; sourceT: number } | null {
  const offs = segmentOffsets(segs)
  for (let i = 0; i < segs.length; i++) {
    if (t >= offs[i] && t < offs[i] + segs[i].duration) {
      return { segIndex: i, sourceId: segs[i].sourceId, sourceT: segs[i].start + (t - offs[i]) }
    }
  }
  if (segs.length && t >= montageDuration(segs)) {
    const last = segs[segs.length - 1]
    return { segIndex: segs.length - 1, sourceId: last.sourceId, sourceT: last.start + last.duration }
  }
  return null
}

function segAt(segs: Segment[], id: string): number {
  return segs.findIndex((s) => s.id === id)
}

/** Garde uniquement la plage [start, end) du montage. */
export function keepRange(st: EditState, sel: Selection): EditState {
  const dur = montageDuration(st.segments)
  const s = normalizeSel(sel, dur)
  const offs = segmentOffsets(st.segments)
  const segments: EditSegment[] = []
  st.segments.forEach((seg, i) => {
    const a = Math.max(s.start, offs[i])
    const b = Math.min(s.end, offs[i] + seg.duration)
    if (b - a > 1e-9) segments.push({ ...seg, start: seg.start + (a - offs[i]), duration: b - a })
  })
  const markers = st.markers
    .filter((m) => m.t >= s.start && m.t < s.end)
    .map((m) => ({ ...m, t: m.t - s.start }))
  return { segments, markers }
}

/** Supprime la plage et rapproche les bouts. Les marqueurs coupés sont ramenés à la jonction. */
export function deleteRange(st: EditState, sel: Selection): EditState {
  const dur = montageDuration(st.segments)
  const s = normalizeSel(sel, dur)
  const cut = s.end - s.start
  const offs = segmentOffsets(st.segments)
  const segments: EditSegment[] = []
  st.segments.forEach((seg, i) => {
    const a = offs[i]
    const b = a + seg.duration
    if (b <= s.start || a >= s.end) {
      segments.push({ ...seg })
    } else {
      const head = Math.max(0, s.start - a)
      const tail = Math.max(0, b - s.end)
      if (head > 1e-9) segments.push({ ...seg, duration: head })
      if (tail > 1e-9) segments.push({ ...seg, start: seg.start + (b - a - tail), duration: tail })
    }
  })
  const markers = st.markers.map((m) => {
    if (m.t >= s.start && m.t < s.end) return { ...m, t: s.start }
    if (m.t >= s.end) return { ...m, t: m.t - cut }
    return m
  })
  return { segments, markers }
}

/**
 * Reconstruit le montage en ne conservant que les intervalles donnés (temps montage).
 * Utilisé pour appliquer les coupures de silences au modèle de segments.
 */
export function segmentsFromIntervals(st: EditState, intervals: { start: number; end: number }[]): EditState {
  const offs = segmentOffsets(st.segments)
  const segments: EditSegment[] = []
  for (const iv of intervals) {
    const a = Math.max(0, iv.start)
    const b = Math.min(montageDuration(st.segments), iv.end)
    if (b - a <= 1e-9) continue
    st.segments.forEach((seg, i) => {
      const sa = Math.max(a, offs[i])
      const sb = Math.min(b, offs[i] + seg.duration)
      if (sb - sa > 1e-9) segments.push({ ...seg, start: seg.start + (sa - offs[i]), duration: sb - sa })
    })
  }
  return { segments, markers: st.markers.map((m) => ({ ...m })) }
}

/** Scinde le segment contenant t en deux segments contigus. */
export function splitAt(st: EditState, t: number): EditState {
  const dur = montageDuration(st.segments)
  const tt = clamp(t, 0, dur)
  const offs = segmentOffsets(st.segments)
  const segments: EditSegment[] = []
  st.segments.forEach((seg, i) => {
    const a = offs[i]
    const b = a + seg.duration
    if (tt > a + 1e-9 && tt < b - 1e-9) {
      segments.push({ ...seg, duration: tt - a })
      segments.push({ ...seg, id: `${seg.id}-b`, start: seg.start + (tt - a), duration: b - tt })
    } else {
      segments.push({ ...seg })
    }
  })
  return { segments, markers: st.markers.map((m) => ({ ...m })) }
}

/** Duplique un segment (copie insérée juste après) ; les marqueurs de la plage source sont copiés aussi. */
export function duplicateSegment(st: EditState, segId: string): EditState {
  const i = segAt(st.segments, segId)
  if (i < 0) return st
  const offs = segmentOffsets(st.segments)
  const seg = st.segments[i]
  const copy: EditSegment = { ...seg, id: `${seg.id}-copie` }
  const segments = [...st.segments.slice(0, i + 1), copy, ...st.segments.slice(i + 1)]
  const newOffs = segmentOffsets(segments)
  const shift = newOffs[i + 1] - offs[i]
  const markers = st.markers.map((m) => ({ ...m }))
  for (const m of st.markers) {
    if (m.sourceT !== undefined && m.sourceT >= seg.start && m.sourceT < seg.start + seg.duration && m.t >= offs[i] && m.t < offs[i] + seg.duration) {
      markers.push({ ...m, id: `${m.id}-copie`, t: m.t + shift })
    }
  }
  return { segments, markers }
}

/** Déplace un segment à la position cible (réordonne les segments) ; les marqueurs suivent leur contenu source. */
export function moveSegmentTo(st: EditState, segId: string, targetT: number): EditState {
  const i = segAt(st.segments, segId)
  if (i < 0) return st
  const dur = montageDuration(st.segments)
  const target = clamp(targetT, 0, Math.max(0, dur - st.segments[i].duration))
  const seg = st.segments[i]
  const oldOff = segmentOffsets(st.segments)[i]
  const rest = st.segments.filter((_, k) => k !== i)
  const offs = segmentOffsets(rest)
  let insertAt = rest.length
  for (let k = 0; k < rest.length; k++) {
    if (target < offs[k] + rest[k].duration / 2) {
      insertAt = k
      break
    }
  }
  const segments = [...rest.slice(0, insertAt), seg, ...rest.slice(insertAt)]
  const newOff = segmentOffsets(segments)[insertAt]
  const delta = newOff - oldOff
  const markers = st.markers.map((m) => {
    if (m.sourceT !== undefined && m.sourceT >= seg.start && m.sourceT < seg.start + seg.duration && Math.abs(m.t - (oldOff + (m.sourceT - seg.start))) < 1e-6) {
      return { ...m, t: m.t + delta }
    }
    return { ...m }
  })
  return { segments, markers }
}

/** Insère un segment d'une autre source à la position t (scinde le segment courant). */
export function insertSourceAt(st: EditState, sourceId: string, sourceStart: number, duration: number, t: number): EditState {
  const split = splitAt(st, t)
  const seg: EditSegment = { id: `seg-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, sourceId, start: sourceStart, duration }
  const offs = segmentOffsets(split.segments)
  let insertAt = split.segments.length
  for (let k = 0; k < split.segments.length; k++) {
    if (t < offs[k] + split.segments[k].duration / 2) {
      insertAt = k
      break
    }
  }
  const segments = [...split.segments.slice(0, insertAt), seg, ...split.segments.slice(insertAt)]
  return { segments, markers: split.markers }
}

export function setSegmentFx(st: EditState, segId: string, fx: { gainDb?: number; fadeIn?: number; fadeOut?: number }): EditState {
  return {
    segments: st.segments.map((s) => (s.id === segId ? { ...s, ...fx } : s)),
    markers: st.markers
  }
}

export function addMarker(st: EditState, t: number, label: string, sourceT?: number, id?: string): EditState {
  const m: Marker = { id: id ?? `mk-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, label: label.trim() || 'Marque', t, sourceT }
  return { segments: st.segments, markers: [...st.markers, m].sort((a, b) => a.t - b.t) }
}

export function updateMarker(st: EditState, id: string, patch: Partial<Marker>): EditState {
  return { segments: st.segments, markers: st.markers.map((m) => (m.id === id ? { ...m, ...patch } : m)).sort((a, b) => a.t - b.t) }
}

export function removeMarker(st: EditState, id: string): EditState {
  return { segments: st.segments, markers: st.markers.filter((m) => m.id !== id) }
}

export interface Rendered {
  channels: Float32Array[]
  frames: number
  peak: number
}

/**
 * Rend le montage (ou une plage du montage) en PCM.
 * Applique gain et fondus par segment ; renvoie le pic pour l'indicateur de saturation.
 */
export function renderMontage(
  st: EditState,
  getChannels: (sourceId: string) => Float32Array[] | undefined,
  sampleRate: number,
  range?: Selection
): Rendered {
  const dur = montageDuration(st.segments)
  const r = range ? normalizeSel(range, dur) : { start: 0, end: dur }
  const offs = segmentOffsets(st.segments)
  const outLen = Math.max(0, Math.round((r.end - r.start) * sampleRate))
  const first = st.segments.length ? getChannels(st.segments[0].sourceId) : undefined
  const nCh = first?.length ?? 1
  const channels: Float32Array[] = Array.from({ length: nCh }, () => new Float32Array(outLen))
  let peak = 0
  st.segments.forEach((seg, i) => {
    const src = getChannels(seg.sourceId)
    if (!src) return
    const a = Math.max(r.start, offs[i])
    const b = Math.min(r.end, offs[i] + seg.duration)
    if (b - a <= 0) return
    const gain = Math.pow(10, (seg.gainDb ?? 0) / 20)
    const fadeInN = Math.min(Math.round((seg.fadeIn ?? 0) * sampleRate), Math.round((b - a) * sampleRate))
    const fadeOutN = Math.min(Math.round((seg.fadeOut ?? 0) * sampleRate), Math.round((b - a) * sampleRate))
    const segLen = Math.round((b - a) * sampleRate)
    const dstOff = Math.round((a - r.start) * sampleRate)
    for (let c = 0; c < Math.min(nCh, src.length); c++) {
      const s = src[c]
      const dst = channels[c]
      const srcOff = Math.round((seg.start + (a - offs[i])) * sampleRate)
      for (let n = 0; n < segLen; n++) {
        let v = (s[srcOff + n] ?? 0) * gain
        if (n < fadeInN) v *= n / fadeInN
        if (n >= segLen - fadeOutN) v *= Math.max(0, (segLen - n) / fadeOutN)
        dst[dstOff + n] = v
        const av = Math.abs(v)
        if (av > peak) peak = av
      }
    }
  })
  return { channels, frames: outLen, peak }
}

export function estimateWavBytes(frames: number, channels: number): number {
  return 44 + frames * channels * 2
}

/** Extraits délimités par les marqueurs : [m[i].t, m[i+1].t), le dernier jusqu'à la fin. */
export function markerExcerpts(markers: Marker[], dur: number): { label: string; start: number; end: number }[] {
  const ms = [...markers].sort((a, b) => a.t - b.t)
  if (ms.length < 2) return []
  const out: { label: string; start: number; end: number }[] = []
  for (let i = 0; i < ms.length; i++) {
    const start = ms[i].t
    const end = i + 1 < ms.length ? ms[i + 1].t : dur
    if (end - start > MIN_SEL) out.push({ label: ms[i].label, start, end })
  }
  return out
}

/** Noms de fichiers sans collision : « nom.wav », « nom (2).wav »… */
export function uniqueFileNames(baseNames: string[], ext: string): string[] {
  const seen = new Map<string, number>()
  return baseNames.map((raw) => {
    const base = raw.replace(/\.[^.]+$/, '').trim() || 'extrait'
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return `${base}${n > 1 ? ` (${n})` : ''}.${ext}`
  })
}
