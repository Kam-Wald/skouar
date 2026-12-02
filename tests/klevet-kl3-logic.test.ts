// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { applyCuts, detectPauses, matchGainDb, planCuts, rmsOf, DEFAULT_PAUSE_PARAMS } from '../src/apps/klevet/silences'
import { applyGainDb, highPass } from '../src/apps/klevet/process'
import { montageDuration, segmentsFromIntervals, type EditSegment, type EditState } from '../src/apps/klevet/edit'

const RATE = 1000 // 1000 Hz : 1 sample = 1 ms
const sig = (n: number, fill: (i: number) => number): Float32Array[] => {
  const d = new Float32Array(n)
  for (let i = 0; i < n; i++) d[i] = fill(i)
  return [d]
}

describe('Klevet KL3 — détection des silences', () => {
  it('détecte une pause au milieu d’un signal', () => {
    // 0-500 ms : son, 500-1500 ms : silence, 1500-2000 ms : son
    const ch = sig(2000, (i) => (i >= 500 && i < 1500 ? 0 : 0.5))
    const pauses = detectPauses(ch, RATE, { threshold: 0.1, minPause: 0.4, keep: 0.1 })
    expect(pauses.length).toBe(1)
    expect(pauses[0].start).toBeGreaterThanOrEqual(0.49)
    expect(pauses[0].end).toBeLessThanOrEqual(1.51)
    expect(pauses[0].end - pauses[0].start).toBeGreaterThanOrEqual(0.9)
  })

  it('ignore les pauses plus courtes que minPause et le bruit de fond au-dessus du seuil', () => {
    const ch = sig(2000, (i) => (i >= 500 && i < 700 ? 0 : 0.5))
    expect(detectPauses(ch, RATE, { threshold: 0.1, minPause: 0.4, keep: 0.1 })).toEqual([])
    const bruyant = sig(2000, () => 0.2)
    expect(detectPauses(bruyant, RATE, { threshold: 0.1, minPause: 0.4, keep: 0.1 }).length).toBe(0)
    expect(detectPauses(bruyant, RATE, { threshold: 0.3, minPause: 0.4, keep: 0.1 }).length).toBe(1)
  })

  it('planCuts conserve la marge "keep" au début de chaque pause', () => {
    const cuts = planCuts([{ start: 1, end: 3 }], 0.2)
    expect(cuts).toEqual([{ from: 1.2, to: 3 }])
    expect(planCuts([{ start: 1, end: 1.1 }], 0.2)).toEqual([])
  })

  it('applyCuts raccourcit le PCM et mappe les temps', () => {
    const ch = sig(2000, (i) => (i >= 500 && i < 1500 ? 0 : 0.5))
    const cuts = planCuts(detectPauses(ch, RATE, { threshold: 0.1, minPause: 0.4, keep: 0.1 }), 0.1)
    const r = applyCuts(ch, RATE, cuts)
    expect(r.frames).toBeLessThan(2000)
    expect(r.newDuration).toBeCloseTo(r.frames / RATE, 5)
    expect(r.map(0.2)).toBeCloseTo(0.2, 3)
    expect(r.map(2)).toBeLessThan(2)
    expect(r.map(2)).toBeGreaterThanOrEqual(0.5)
    // contenu conservé : le début et la fin ont toujours du signal
    expect(r.channels[0][10]).toBeCloseTo(0.5, 5)
    expect(r.channels[0][r.frames - 10]).toBeCloseTo(0.5, 5)
  })

  it('rmsOf et matchGainDb (borné ±12 dB)', () => {
    const a = sig(1000, () => 0.1)
    const b = sig(1000, () => 0.2)
    expect(rmsOf(a)).toBeCloseTo(0.1, 5)
    expect(matchGainDb(a, b)).toBeCloseTo(-6.02, 1)
    expect(matchGainDb(b, a)).toBeCloseTo(6.02, 1)
    const tiny = sig(1000, () => 0.0001)
    expect(Math.abs(matchGainDb(tiny, a))).toBeLessThanOrEqual(12)
    expect(matchGainDb([], b)).toBe(0)
  })

  it('paramètres par défaut adaptés à la voix', () => {
    expect(DEFAULT_PAUSE_PARAMS.threshold).toBeGreaterThan(0.01)
    expect(DEFAULT_PAUSE_PARAMS.minPause).toBeGreaterThanOrEqual(0.3)
    expect(DEFAULT_PAUSE_PARAMS.keep).toBeGreaterThan(0)
  })
})

describe('Klevet KL3 — traitements voix', () => {
  it('applyGainDb met à l’échelle sans toucher à l’original', () => {
    const ch = sig(100, () => 0.5)
    const out = applyGainDb(ch, 6)
    expect(out[0][10]).toBeCloseTo(0.5 * Math.pow(10, 6 / 20), 5)
    expect(ch[0][10]).toBeCloseTo(0.5, 5)
  })

  it('highPass atténue fortement une composante continue', () => {
    const dc = sig(2000, () => 0.8)
    const out = highPass(dc, RATE, 100)
    expect(Math.abs(out[0][1999])).toBeLessThan(0.05)
    const ac = sig(2000, (i) => 0.8 * Math.sin(i / 2))
    const outAc = highPass(ac, RATE, 100)
    let peak = 0
    for (let i = 500; i < 2000; i++) peak = Math.max(peak, Math.abs(outAc[0][i]))
    expect(peak).toBeGreaterThan(0.3)
  })
})

describe('Klevet KL3 — application des coupures au modèle de segments', () => {
  it('segmentsFromIntervals reconstruit le montage avec les bons tronçons de source', () => {
    const seg = (id: string, start: number, duration: number): EditSegment => ({ id, sourceId: 's1', start, duration })
    const st: EditState = { segments: [seg('a', 0, 10), seg('b', 0, 10)], markers: [] }
    // on garde [0,4) et [6,20) du montage → coupe de 2 s au milieu
    const r = segmentsFromIntervals(st, [
      { start: 0, end: 4 },
      { start: 6, end: 20 }
    ])
    expect(montageDuration(r.segments)).toBe(18)
    expect(r.segments[0]).toMatchObject({ id: 'a', start: 0, duration: 4 })
    expect(r.segments[1]).toMatchObject({ id: 'a', start: 6, duration: 4 })
    expect(r.segments[2]).toMatchObject({ id: 'b', start: 0, duration: 10 })
  })
})
