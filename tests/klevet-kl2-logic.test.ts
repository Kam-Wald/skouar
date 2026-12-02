// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import {
  addMarker,
  deleteRange,
  duplicateSegment,
  estimateWavBytes,
  insertSourceAt,
  keepRange,
  mapMontageToSource,
  markerExcerpts,
  montageDuration,
  moveSegmentTo,
  normalizeSel,
  removeMarker,
  renderMontage,
  segmentIndexAt,
  setSegmentFx,
  splitAt,
  uniqueFileNames,
  updateMarker,
  type EditState
} from '../src/apps/klevet/edit'
import type { EditSegment } from '../src/apps/klevet/edit'

const seg = (id: string, start: number, duration: number, extra: Partial<EditSegment> = {}): EditSegment => ({ id, sourceId: 's1', start, duration, ...extra })

const st = (segments: EditSegment[], markers: EditState['markers'] = []): EditState => ({ segments, markers })

const src = (n: number, fill: (i: number) => number): Float32Array[] => {
  const d = new Float32Array(n)
  for (let i = 0; i < n; i++) d[i] = fill(i)
  return [d]
}
const RATE = 100 // 100 Hz pour des calculs lisibles

describe('Klevet KL2 — moteur de montage non destructif', () => {
  it('durée du montage et index de segment', () => {
    const s = [seg('a', 0, 10), seg('b', 0, 5)]
    expect(montageDuration(s)).toBe(15)
    expect(segmentIndexAt(s, 0)).toBe(0)
    expect(segmentIndexAt(s, 12)).toBe(1)
    expect(mapMontageToSource(s, 12)).toEqual({ segIndex: 1, sourceId: 's1', sourceT: 2 })
  })

  it('normalizeSel : ordre et bornes', () => {
    expect(normalizeSel({ start: 8, end: 2 }, 10)).toEqual({ start: 2, end: 8 })
    expect(normalizeSel({ start: -5, end: 99 }, 10).end).toBe(10)
    expect(normalizeSel({ start: 5, end: 5 }, 10).end).toBeGreaterThan(5)
  })

  it('keepRange ne garde que la plage, marqueurs décalés', () => {
    const s = st([seg('a', 0, 10), seg('b', 0, 10)], [
      { id: 'm1', label: 'dans', t: 5 },
      { id: 'm2', label: 'dehors', t: 15 }
    ])
    const r = keepRange(s, { start: 4, end: 12 })
    expect(montageDuration(r.segments)).toBe(8)
    expect(r.segments[0]).toMatchObject({ id: 'a', start: 4, duration: 6 })
    expect(r.segments[1]).toMatchObject({ id: 'b', start: 0, duration: 2 })
    expect(r.markers).toEqual([{ id: 'm1', label: 'dans', t: 1 }])
  })

  it('deleteRange rapproche et décale les marqueurs, marqueurs coupés ramenés à la jonction', () => {
    const s = st([seg('a', 0, 20)], [
      { id: 'm1', label: 'avant', t: 2 },
      { id: 'm2', label: 'coupé', t: 6 },
      { id: 'm3', label: 'après', t: 15 }
    ])
    const r = deleteRange(s, { start: 5, end: 10 })
    expect(montageDuration(r.segments)).toBe(15)
    expect(r.segments.length).toBe(2)
    expect(r.segments[0].duration).toBe(5)
    expect(r.segments[1]).toMatchObject({ start: 10, duration: 10 })
    expect(r.markers.find((m) => m.id === 'm1')?.t).toBe(2)
    expect(r.markers.find((m) => m.id === 'm2')?.t).toBe(5)
    expect(r.markers.find((m) => m.id === 'm3')?.t).toBe(10)
  })

  it('splitAt scinde le segment contenant le point', () => {
    const r = splitAt(st([seg('a', 0, 10)]), 4)
    expect(r.segments.length).toBe(2)
    expect(r.segments[0].duration).toBe(4)
    expect(r.segments[1]).toMatchObject({ start: 4, duration: 6 })
  })

  it('duplicateSegment insère une copie après et duplique les marqueurs de la plage', () => {
    const s = st([seg('a', 0, 10), seg('b', 0, 5)], [{ id: 'm1', label: 'x', t: 3, sourceT: 3 }])
    const r = duplicateSegment(s, 'a')
    expect(r.segments.map((x) => x.id)).toEqual(['a', 'a-copie', 'b'])
    expect(montageDuration(r.segments)).toBe(25)
    const copies = r.markers.filter((m) => m.id === 'm1-copie')
    expect(copies.length).toBe(1)
    expect(copies[0].t).toBe(13)
  })

  it('moveSegmentTo réordonne et fait suivre les marqueurs du contenu', () => {
    const s = st([seg('a', 0, 10), seg('b', 0, 10)], [{ id: 'm1', label: 'sur b', t: 12, sourceT: 2 }])
    const r = moveSegmentTo(s, 'b', 0)
    expect(r.segments[0].id).toBe('b')
    expect(r.markers.find((m) => m.id === 'm1')?.t).toBe(2)
  })

  it('insertSourceAt scinde et insère une seconde prise', () => {
    const r = insertSourceAt(st([seg('a', 0, 10)]), 's2', 0, 4, 6)
    expect(r.segments.length).toBe(3)
    expect(r.segments.map((x) => x.sourceId)).toEqual(['s1', 's2', 's1'])
    expect(montageDuration(r.segments)).toBe(14)
  })

  it('setSegmentFx applique gain et fondus', () => {
    const r = setSegmentFx(st([seg('a', 0, 10)]), 'a', { gainDb: 6, fadeIn: 1, fadeOut: 2 })
    expect(r.segments[0]).toMatchObject({ gainDb: 6, fadeIn: 1, fadeOut: 2 })
  })

  it('marqueurs : ajout trié, renommage, déplacement, suppression', () => {
    let s = addMarker(st([seg('a', 0, 10)]), 5, 'B')
    s = addMarker(s, 2, 'A')
    expect(s.markers.map((m) => m.label)).toEqual(['A', 'B'])
    s = updateMarker(s, s.markers[0].id, { label: 'A2', t: 3 })
    expect(s.markers[0]).toMatchObject({ label: 'A2', t: 3 })
    s = removeMarker(s, s.markers[1].id)
    expect(s.markers.length).toBe(1)
  })

  it('renderMontage : copie, gain, fondus et pic de saturation', () => {
    const sources = new Map([['s1', src(1000, () => 0.5)]])
    const s = st([seg('a', 0, 5, { gainDb: 6, fadeIn: 1, fadeOut: 1 })])
    const r = renderMontage(s, (id) => sources.get(id), RATE)
    expect(r.frames).toBe(500)
    expect(r.peak).toBeGreaterThan(0.5) // gain +6 dB sur 0.5 → ~1.0
    expect(r.peak).toBeLessThanOrEqual(1.01)
    const noGain = renderMontage(st([seg('a', 0, 5)]), (id) => sources.get(id), RATE)
    expect(noGain.peak).toBeCloseTo(0.5, 5)
    const loud = renderMontage(st([seg('a', 0, 5, { gainDb: 12 })]), (id) => sources.get(id), RATE)
    expect(loud.peak).toBeGreaterThan(1) // saturation détectée
    const range = renderMontage(st([seg('a', 0, 10)]), (id) => sources.get(id), RATE, { start: 2, end: 4 })
    expect(range.frames).toBe(200)
  })

  it('renderMontage concatène plusieurs segments dans l’ordre', () => {
    const sources = new Map([
      ['s1', src(100, () => 0.2)],
      ['s2', src(100, () => 0.8)]
    ])
    const s = st([seg('a', 0, 1), { ...seg('b', 0, 1), sourceId: 's2' }])
    const r = renderMontage(s, (id) => sources.get(id), RATE)
    expect(r.frames).toBe(200)
    expect(r.channels[0][50]).toBeCloseTo(0.2, 5)
    expect(r.channels[0][150]).toBeCloseTo(0.8, 5)
  })

  it('markerExcerpts découpe entre marqueurs, dernier extrait jusqu’à la fin', () => {
    const ex = markerExcerpts(
      [
        { id: '1', label: 'A', t: 2 },
        { id: '2', label: 'B', t: 5 },
        { id: '3', label: 'C', t: 8 }
      ],
      10
    )
    expect(ex).toEqual([
      { label: 'A', start: 2, end: 5 },
      { label: 'B', start: 5, end: 8 },
      { label: 'C', start: 8, end: 10 }
    ])
    expect(markerExcerpts([{ id: '1', label: 'A', t: 2 }], 10)).toEqual([])
  })

  it('uniqueFileNames gère les collisions', () => {
    expect(uniqueFileNames(['extrait', 'extrait', 'autre'], 'wav')).toEqual(['extrait.wav', 'extrait (2).wav', 'autre.wav'])
  })

  it('estimateWavBytes : 44 + PCM 16 bits', () => {
    expect(estimateWavBytes(1000, 2)).toBe(44 + 4000)
  })
})
