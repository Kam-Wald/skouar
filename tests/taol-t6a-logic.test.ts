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

describe('Taol — complétion de fonctions et plages au clic (logique pure, CDC §7.B/§7.C)', () => {
  it('FUNC_META couvre les 41 fonctions avec signature + description', async () => {
    const { FUNC_META } = await import('../src/apps/taol/fnmeta')
    expect(Object.keys(FUNC_META).length).toBe(41)
    for (const [name, m] of Object.entries(FUNC_META)) {
      expect(m.sig.startsWith(`${name}(`)).toBe(true)
      expect(m.desc.length).toBeGreaterThanOrEqual(3)
    }
  })

  it('fnPrefixAt : préfixe de fonction en cours de frappe, sinon rien', async () => {
    const { fnPrefixAt } = await import('../src/apps/taol/fnmeta')
    expect(fnPrefixAt('=SOM')).toBe('SOM')
    expect(fnPrefixAt('=SOMME(B2:B3)+MOY')).toBe('MOY')
    expect(fnPrefixAt('=SOMME(')).toBe('')
    expect(fnPrefixAt('=SOMME(B2')).toBe('')
    expect(fnPrefixAt('texte')).toBe('')
    expect(fnPrefixAt('=15+')).toBe('')
  })

  it('suggestFns / completeFn : filtre par préfixe, Tab complète avec « NOM( »', async () => {
    const { suggestFns, completeFn } = await import('../src/apps/taol/fnmeta')
    const som = suggestFns('SOM')
    expect(som.map((f) => f.name)).toEqual(['SOMME', 'SOMME.SI', 'SOMME.SI.ET'])
    expect(completeFn('=SOM', 'SOMME')).toBe('=SOMME(')
    expect(completeFn('=SOMME(B2:B3)+MOY', 'MOYENNE')).toBe('=SOMME(B2:B3)+MOYENNE(')
    expect(suggestFns('')).toEqual([])
    expect(suggestFns('SOMME').map((f) => f.name)).toEqual(['SOMME.SI', 'SOMME.SI.ET'])
  })

  it('insertRef : insère la référence, Maj étend en plage (§7.C)', async () => {
    const { insertRef } = await import('../src/apps/taol/fnmeta')
    expect(insertRef('=SOMME(', 'B2', null, false)).toBe('=SOMME(B2')
    expect(insertRef('=SOMME(B2', 'B3', 'B2', true)).toBe('=SOMME(B2:B3')
    expect(insertRef('=SOMME(B2', 'B3', 'B2', false)).toBe('=SOMME(B2B3')
  })

  it('searchCells / replaceCells : recherche feuille + remplacement (prépa §7.G)', async () => {
    const { searchCells, replaceCells } = await import('../src/apps/taol/logic')
    const { recalcWorkbook } = await import('../src/apps/taol/logic')
    const sh = { id: 's1', name: 'F', cells: { A1: { v: 'pomme' }, B2: { v: 'poire' }, A3: { v: 'pomme' }, B4: { f: 'SOMME(B2:B3)' } } }
    const wb = { id: 'w', name: 'T', createdAt: 0, updatedAt: 0, sheets: [sh], activeSheetId: 's1', activeCell: 'A1' }
    expect(searchCells(sh, 'pomme')).toEqual([
      { col: 0, row: 0 },
      { col: 0, row: 2 }
    ])
    const n = replaceCells(sh, 'pomme', 'abricot')
    expect(n).toBe(2)
    expect(sh.cells.A1?.v).toBe('abricot')
    recalcWorkbook(wb)
    expect(sh.cells.B4?.v).toBe(0)
  })
})
