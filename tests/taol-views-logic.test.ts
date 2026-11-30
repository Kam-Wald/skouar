// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
import type { Sheet, Workbook } from '../src/apps/taol/logic'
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

const mkWb = (cells: Sheet['cells']): { sh: Sheet; wb: Workbook } => {
  const sh: Sheet = { id: 's1', name: 'Feuil 1', cells }
  const wb: Workbook = { id: 'w1', name: 'T', createdAt: 0, updatedAt: 0, sheets: [sh], activeSheetId: 's1', activeCell: 'A1' }
  return { sh, wb }
}

describe('Taol — vues : tri multi-critères, filtres, structure feuilles (logique pure, CDC §8)', () => {
  it('cycleSort : aucun → croissant → décroissant → retiré, sort = premier critère', async () => {
    const { cycleSort } = await import('../src/apps/taol/views')
    const { emptyView } = await import('../src/apps/taol/logic')
    let v = emptyView()
    v = cycleSort(v, 1)
    expect(v.sorts).toEqual([{ col: 1, dir: 1 }])
    expect(v.sort).toEqual({ col: 1, dir: 1 })
    v = cycleSort(v, 1)
    expect(v.sorts).toEqual([{ col: 1, dir: -1 }])
    v = cycleSort(v, 1)
    expect(v.sorts).toEqual([])
    expect(v.sort).toBeNull()
    v = cycleSort(v, 0)
    v = cycleSort(v, 1)
    expect(v.sorts).toEqual([{ col: 0, dir: 1 }, { col: 1, dir: 1 }])
    expect(v.sort).toEqual({ col: 0, dir: 1 })
  })

  it('viewRows : tri multi-critères (colonne B puis A), non destructif (clés A1 intactes)', async () => {
    const { viewRows, emptyView } = await import('../src/apps/taol/logic')
    const { setSortCriteria } = await import('../src/apps/taol/views')
    const { sh } = mkWb({ A1: { v: 'b' }, B1: { v: 2 }, A2: { v: 'a' }, B2: { v: 2 }, A3: { v: 'a' }, B3: { v: 1 }, A4: { v: 'b' }, B4: { v: 1 } })
    expect(viewRows(sh, setSortCriteria(emptyView(), [{ col: 1, dir: 1 }]))).toEqual([2, 3, 0, 1])
    expect(viewRows(sh, setSortCriteria(emptyView(), [{ col: 1, dir: 1 }, { col: 0, dir: 1 }]))).toEqual([2, 3, 1, 0])
    expect(viewRows(sh, setSortCriteria(emptyView(), [{ col: 1, dir: -1 }, { col: 0, dir: -1 }]))).toEqual([0, 1, 3, 2])
    expect(sh.cells.A1?.v).toBe('b')
    expect(Object.keys(sh.cells).sort()).toEqual(['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4'])
  })

  it('viewRows : lignes masquées exclues de l’affichage', async () => {
    const { viewRows, emptyView, toggleHidden } = await import('../src/apps/taol/logic')
    const { sh } = mkWb({ A1: { v: 'x' }, A2: { v: 'y' }, A3: { v: 'z' } })
    toggleHidden(sh, 'row', 1)
    expect(viewRows(sh, emptyView())).toEqual([0, 2])
    expect(sh.cells.A2?.v).toBe('y')
  })

  it('toggleFilterValue / setFilterAll : null = tout, liste sinon', async () => {
    const { viewRows, emptyView } = await import('../src/apps/taol/logic')
    const { toggleFilterValue, setFilterAll, viewOf } = await import('../src/apps/taol/views')
    const { sh } = mkWb({ A1: { v: 'x' }, A2: { v: 'y' } })
    let v = emptyView()
    v = toggleFilterValue(v, sh, 0, 'x')
    expect(v.filters[0]).toEqual(['y'])
    expect(viewRows(sh, v)).toEqual([1])
    v = toggleFilterValue(v, sh, 0, 'y')
    expect(v.filters[0]).toEqual([])
    expect(viewRows(sh, v)).toEqual([])
    v = toggleFilterValue(v, sh, 0, 'x')
    expect(v.filters[0]).toEqual(['x'])
    v = setFilterAll(v, 0, true)
    expect(v.filters[0]).toBeNull()
    expect(viewRows(sh, v)).toEqual([0, 1])
    v = setFilterAll(v, 0, false)
    expect(v.filters[0]).toEqual([])
    expect(viewOf(sh).filters).toEqual({})
  })

  it('autoWidthPx : max longueur affichage × 8 + 18, borné 40–400', async () => {
    const { autoWidthPx } = await import('../src/apps/taol/views')
    const empty = mkWb({}).sh
    expect(autoWidthPx(empty, 0)).toBe(40)
    const { sh } = mkWb({ A1: { v: 'hello' } })
    expect(autoWidthPx(sh, 0)).toBe(58)
    const big = mkWb({ A1: { v: 'x'.repeat(100) } }).sh
    expect(autoWidthPx(big, 0)).toBe(400)
    const f = mkWb({ A1: { v: 13.5, f: 'MOYENNE(B2:B3)' } }).sh
    expect(autoWidthPx(f, 0)).toBe(Math.max(40, Math.min(400, (4 + 2) * 8 + 18)))
  })

  it('feuilles : addSheet / nextSheetName / duplicateSheet / deleteSheet / renameSheet', async () => {
    const { addSheet, nextSheetName, duplicateSheet, deleteSheet, renameSheet } = await import('../src/apps/taol/views')
    const { sh, wb } = mkWb({ A1: { v: 'x' } })
    expect(nextSheetName(wb)).toBe('Feuil 2')
    const s2 = addSheet(wb)
    expect(s2.name).toBe('Feuil 2')
    expect(wb.sheets.length).toBe(2)
    const copy = duplicateSheet(wb, 's1')!
    expect(copy).toBeTruthy()
    expect(copy.id).not.toBe('s1')
    expect(copy.name).toBe('Feuil 1 — copie')
    expect(wb.sheets[1].id).toBe(copy.id)
    expect(copy.cells.A1?.v).toBe('x')
    expect(copy.cells).not.toBe(sh.cells)
    expect(deleteSheet(wb, copy.id)).toBe(true)
    expect(wb.sheets.length).toBe(2)
    wb.activeSheetId = 's1'
    expect(deleteSheet(wb, 's1')).toBe(true)
    expect(wb.activeSheetId).toBe(wb.sheets[0].id)
    expect(deleteSheet(wb, wb.sheets[0].id)).toBe(false)
    expect(renameSheet(wb, wb.sheets[0].id, '  Notes  ')).toBe(true)
    expect(wb.sheets[0].name).toBe('Notes')
    expect(renameSheet(wb, wb.sheets[0].id, '   ')).toBe(false)
    expect(renameSheet(wb, 'inconnu', 'x')).toBe(false)
  })
})
