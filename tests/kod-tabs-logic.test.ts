// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { addTab, closeOthers, closeRight, closeTab, moveTab, reopenTab, stepBookmark, stepIn, toggleBookmark, togglePin, CLOSED_CAP } from '../src/apps/kod/tabs'

describe('kod — onglets + signets (logique pure, CDC §7.A/§6.B)', () => {
  it('addTab : dédoublonne', () => {
    expect(addTab(['a'], 'a')).toEqual(['a'])
    expect(addTab(['a'], 'b')).toEqual(['a', 'b'])
  })

  it('closeTab : retire, active bascule sur le voisin, fermé empilé (cap)', () => {
    const r = closeTab(['a', 'b', 'c'], 'b', [], 'b')
    expect(r.openTabs).toEqual(['a', 'c'])
    expect(r.activeTab).toBe('c')
    expect(r.closedTabs).toEqual(['b'])
    const r2 = closeTab(['a', 'b'], 'a', ['x'], 'a')
    expect(r2.activeTab).toBe('b')
    expect(r2.closedTabs).toEqual(['a', 'x'])
    const r3 = closeTab(['a'], 'a', [], 'a')
    expect(r3).toEqual({ openTabs: [], activeTab: null, closedTabs: ['a'] })
    let closed: string[] = []
    for (let i = 0; i < CLOSED_CAP + 5; i++) closed = closeTab(['a'], null, closed, `f${i}`).closedTabs
    expect(closed.length).toBe(CLOSED_CAP)
    expect(closed[0]).toBe(`f${CLOSED_CAP + 4}`)
  })

  it('reopenTab : rouvre le dernier fermé et l’active', () => {
    const r = reopenTab(['a'], 'a', ['b', 'c'])
    expect(r).toEqual({ openTabs: ['a', 'b'], activeTab: 'b', closedTabs: ['c'] })
    expect(reopenTab(['a'], 'a', [])).toEqual({ openTabs: ['a'], activeTab: 'a', closedTabs: [] })
  })

  it('moveTab : réordonne avant la cible, ou en fin si cible null', () => {
    expect(moveTab(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'a', 'c'])
    expect(moveTab(['a', 'b', 'c'], 'c', null)).toEqual(['a', 'b', 'c'])
    expect(moveTab(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b'])
    expect(moveTab(['a'], 'x', null)).toEqual(['a'])
  })

  it('closeOthers / closeRight : conservent la cible', () => {
    expect(closeOthers(['a', 'b', 'c'], 'b')).toEqual(['b'])
    expect(closeRight(['a', 'b', 'c'], 'b')).toEqual(['a', 'b'])
    expect(closeRight(['a', 'b'], 'x')).toEqual(['a', 'b'])
  })

  it('togglePin : ajoute/retire', () => {
    expect(togglePin([], 'a')).toEqual(['a'])
    expect(togglePin(['a', 'b'], 'a')).toEqual(['b'])
  })

  it('toggleBookmark : pose/retire, trié, clé nettoyée quand vide', () => {
    let bm: Record<string, number[]> = {}
    bm = toggleBookmark(bm, 'n1', 4)
    bm = toggleBookmark(bm, 'n1', 1)
    expect(bm).toEqual({ n1: [1, 4] })
    bm = toggleBookmark(bm, 'n1', 4)
    expect(bm).toEqual({ n1: [1] })
    bm = toggleBookmark(bm, 'n1', 1)
    expect(bm).toEqual({})
    bm = toggleBookmark(bm, 'n2', 0)
    expect(bm).toEqual({ n2: [0] })
  })

  it('stepIn / stepBookmark : suivant/précédent avec bouclage', () => {
    expect(stepIn([1, 4, 9], 0, 1)).toBe(1)
    expect(stepIn([1, 4, 9], 4, 1)).toBe(9)
    expect(stepIn([1, 4, 9], 9, 1)).toBe(1)
    expect(stepIn([1, 4, 9], 9, -1)).toBe(4)
    expect(stepIn([1, 4, 9], 0, -1)).toBe(9)
    expect(stepIn([], 0, 1)).toBeNull()
    expect(stepBookmark({ n: [2, 5] }, 'n', 3, 1)).toBe(5)
    expect(stepBookmark({}, 'n', 3, 1)).toBeNull()
  })
})
