// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
import type { Sheet } from '../src/apps/taol/logic'
import 'fake-indexeddb/auto'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

describe('Taol — graphiques (logique pure, CDC §10)', () => {
  it('chartData : en-tête + première colonne comme libellés', async () => {
    const { chartData } = await import('../src/apps/taol/logic')
    const sh: Sheet = {
      id: 's1',
      name: 'F',
      cells: { A1: { v: 'Élève' }, B1: { v: 'Note' }, A2: { v: 'Ana' }, B2: { v: 15 }, A3: { v: 'Tom' }, B3: { v: 12 } }
    }
    const d = chartData(sh, { c1: 0, r1: 0, c2: 1, r2: 2 }, { header: true, firstColLabels: true, seriesInRows: false })
    expect(d.labels).toEqual(['Ana', 'Tom'])
    expect(d.series).toEqual([{ name: 'Note', values: [15, 12] }])
    const d2 = chartData(sh, { c1: 0, r1: 0, c2: 1, r2: 2 }, { header: false, firstColLabels: false, seriesInRows: true })
    expect(d2.series.length).toBe(3)
  })

  it('niceScale / niceFloor : échelle « nice »', async () => {
    const { niceScale, niceFloor } = await import('../src/apps/taol/logic')
    const a = niceScale(15)
    expect(a.max).toBeGreaterThanOrEqual(15)
    expect(a.step).toBeGreaterThan(0)
    expect(a.max % a.step).toBeCloseTo(0, 9)
    expect(niceFloor(-3).min).toBeLessThanOrEqual(-3)
    expect(niceFloor(5).min).toBe(0)
  })
})
