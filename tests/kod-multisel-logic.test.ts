// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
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

describe('Kod — multi-curseur & sélection colonne (logique pure, CDC §6.F)', () => {
  it('allOccurrences / addOccurrence / nextOccurrence', async () => {
    const { allOccurrences, addOccurrence, nextOccurrence } = await import('../src/apps/kod/multisel')
    const c = 'foo bar foo baz foo'
    expect(allOccurrences(c, 'foo')).toEqual([{ s: 0, e: 3 }, { s: 8, e: 11 }, { s: 16, e: 19 }])
    expect(nextOccurrence(c, 'foo', 4)).toBe(8)
    expect(nextOccurrence(c, 'foo', 17)).toBe(-1)
    expect(nextOccurrence(c, '', 0)).toBe(-1)
    let r = addOccurrence(c, [], 1)
    expect(r).toEqual([{ s: 0, e: 3 }])
    r = addOccurrence(c, r, 9)
    expect(r).toEqual([{ s: 0, e: 3 }, { s: 8, e: 11 }])
    r = addOccurrence(c, r, 17)
    expect(r.length).toBe(3)
    expect(addOccurrence(c, r, 17).length).toBe(3)
    expect(addOccurrence('abc', [], 1)).toEqual([{ s: 0, e: 3 }])
    expect(addOccurrence('a b', [], 1)).toEqual([{ s: 0, e: 1 }])
    expect(addOccurrence(' ', [], 0)).toEqual([])
  })

  it('applyMultiEdit : frappe / Backspace / Delete sur toutes les plages, droite→gauche', async () => {
    const { applyMultiEdit } = await import('../src/apps/kod/multisel')
    const c = 'foo bar foo baz foo'
    const rs = [{ s: 0, e: 3 }, { s: 8, e: 11 }, { s: 16, e: 19 }]
    expect(applyMultiEdit(c, rs, 'x').content).toBe('x bar x baz x')
    expect(applyMultiEdit(c, rs, 'Backspace').content).toBe(' bar  baz ')
    expect(applyMultiEdit(c, rs, 'Delete').content).toBe(' bar  baz ')
    const single = [{ s: 2, e: 2 }]
    expect(applyMultiEdit('abcd', single, 'Backspace').content).toBe('acd')
    expect(applyMultiEdit('abcd', single, 'Delete').content).toBe('abd')
    expect(applyMultiEdit('abcd', single, 'Z').content).toBe('abZcd')
  })

  it('columnRanges / columnEdit : rectangle de colonnes, padding espaces, mode del', async () => {
    const { columnRanges, columnEdit } = await import('../src/apps/kod/multisel')
    const c = 'aaa\nbb\ncccc\ndd'
    const cs = columnRanges(c, 1, 8)
    expect(cs.col).toBe(1)
    expect(cs.lineA).toBe(0)
    expect(cs.lineB).toBe(2)
    const r = columnEdit(c, cs, '>')
    expect(r.content).toBe('a>aa\nb>b\nc>ccc\ndd')
    const cs2 = columnRanges(c, 2, 13)
    expect(cs2.col).toBe(1)
    expect(cs2.lineB).toBe(3)
    const r2 = columnEdit(c, cs2, '*')
    expect(r2.content).toBe('a*aa\nb*b\nc*ccc\nd*d')
    const r3 = columnEdit(c, cs2, '', 'del')
    expect(r3.content).toBe('aa\nb\nccc\nd')
  })
})
