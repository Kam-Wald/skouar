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

describe('Taol — grille (logique pure, CDC §7)', () => {
  it('sélections : normBox, boxOfKey, boxContains, selContains, moveBox', async () => {
    const { normBox, boxOfKey, boxContains, selContains, moveBox } = await import('../src/apps/taol/grid')
    expect(normBox(3, 4, 1, 2)).toEqual({ c1: 1, r1: 2, c2: 3, r2: 4 })
    expect(boxOfKey('B3')).toEqual({ c1: 1, r1: 2, c2: 1, r2: 2 })
    expect(boxOfKey('zz')).toBe(null)
    expect(boxContains({ c1: 1, r1: 1, c2: 3, r2: 3 }, 2, 2)).toBe(true)
    expect(boxContains({ c1: 1, r1: 1, c2: 3, r2: 3 }, 4, 2)).toBe(false)
    expect(selContains([{ c1: 0, r1: 0, c2: 1, r2: 1 }, { c1: 5, r1: 5, c2: 6, r2: 6 }], 5, 5)).toBe(true)
    expect(moveBox({ c1: 0, r1: 0, c2: 1, r2: 1 }, -1, 0, 10, 10)).toEqual({ c1: 0, r1: 0, c2: 1, r2: 1 })
    expect(moveBox({ c1: 2, r1: 2, c2: 3, r2: 3 }, 1, 1, 5, 5)).toEqual({ c1: 3, r1: 3, c2: 4, r2: 4 })
  })

  it('copyClip / pasteClip : formules ajustées (shiftRefs), modes values/formulas/styles', async () => {
    const { copyClip, pasteClip } = await import('../src/apps/taol/grid')
    const { recalcWorkbook } = await import('../src/apps/taol/logic')
    const mk = (cells: Sheet['cells']): { sh: Sheet; wb: Workbook } => {
      const sh: Sheet = { id: 's1', name: 'F', cells }
      const wb: Workbook = { id: 'w', name: 'T', createdAt: 0, updatedAt: 0, sheets: [sh], activeSheetId: 's1', activeCell: 'A1' }
      recalcWorkbook(wb)
      return { sh, wb }
    }
    const { sh, wb } = mk({ B4: { f: 'MOYENNE(B2:B3)' }, B2: { v: 15 }, B3: { v: 12 } })
    const clip = copyClip(sh, { c1: 1, r1: 3, c2: 1, r2: 3 })
    expect(Object.keys(clip.cells)).toEqual(['A1'])
    pasteClip(sh, { c1: 1, r1: 4, c2: 1, r2: 4 }, clip, 'all')
    expect(sh.cells.B5?.f).toBe('MOYENNE(B3:B4)')
    recalcWorkbook(wb)
    expect(sh.cells.B5?.v).toBe(12.75)
    pasteClip(sh, { c1: 2, r1: 4, c2: 2, r2: 4 }, clip, 'values')
    expect(sh.cells.C5?.f).toBeUndefined()
    expect(sh.cells.C5?.v).toBe(13.5)
    pasteClip(sh, { c1: 3, r1: 4, c2: 3, r2: 4 }, clip, 'formulas')
    expect(sh.cells.D5?.f).toBe('MOYENNE(D3:D4)')
  })

  it('pasteTsv : colle une grille TSV avec typage (nombres FR)', async () => {
    const { pasteTsv } = await import('../src/apps/taol/grid')
        const sh: Sheet = { id: 's1', name: 'F', cells: {} }
    const n = pasteTsv(sh, { c1: 2, r1: 2, c2: 3, r2: 3 }, 'x\ty\n1,5\t=SOMME(A1:A2)')
    expect(n).toBe(4)
    expect(sh.cells.C3?.v).toBe('x')
    expect(sh.cells.D3?.v).toBe('y')
    expect(sh.cells.C4?.v).toBe(1.5)
    expect(sh.cells.D4?.f).toBe('SOMME(A1:A2)')
  })

  it('fillDown / fillRight : recopie avec ajustement des formules', async () => {
    const { fillDown, fillRight } = await import('../src/apps/taol/grid')
        const sh: Sheet = { id: 's1', name: 'F', cells: { A1: { v: 5 }, B1: { f: 'A1*2' } } }
    fillDown(sh, { c1: 0, r1: 0, c2: 1, r2: 2 })
    expect(sh.cells.A2?.v).toBe(5)
    expect(sh.cells.B2?.f).toBe('A2*2')
    expect(sh.cells.B3?.f).toBe('A3*2')
    const sh2: Sheet = { id: 's1', name: 'F', cells: { A1: { v: 5 }, A2: { f: 'A1*2' } } }
    fillRight(sh2, { c1: 0, r1: 0, c2: 2, r2: 1 })
    expect(sh2.cells.B1?.v).toBe(5)
    expect(sh2.cells.B2?.f).toBe('B1*2')
    expect(sh2.cells.C2?.f).toBe('C1*2')
  })

  it('undo/redo par snapshots : pushSnap / undoSnap / redoSnap', async () => {
    const { pushSnap, undoSnap, redoSnap } = await import('../src/apps/taol/grid')
        const wb = (n: number): Workbook => ({ id: 'w', name: 'T', createdAt: 0, updatedAt: 0, sheets: [], activeSheetId: '', activeCell: String(n) })
    let past: Workbook[] = []
    let future: Workbook[] = []
    let p = pushSnap(past, future, wb(1))
    past = p.past
    future = p.future
    p = pushSnap(past, future, wb(2))
    past = p.past
    const u = undoSnap(past, future, wb(3))
    expect(u).toBeTruthy()
    expect(u!.wb.activeCell).toBe('2')
    const r = redoSnap(u!.past, u!.future, u!.wb)
    expect(r).toBeTruthy()
    expect(r!.wb.activeCell).toBe('3')
    expect(undoSnap([], [], wb(1))).toBe(null)
  })

  it('statusSel : somme/moyenne/nb sur la sélection (union des boîtes, sans doublons)', async () => {
    const { statusSel } = await import('../src/apps/taol/grid')
        const sh: Sheet = { id: 's1', name: 'F', cells: { B2: { v: 15 }, B3: { v: 12 }, B4: { f: 'MOYENNE(B2:B3)', v: 13.5 } } }
    const st = statusSel(sh, [{ c1: 1, r1: 1, c2: 1, r2: 3 }])
    expect(st.nb).toBe(3)
    expect(st.somme).toBe(40.5)
    const st2 = statusSel(sh, [{ c1: 1, r1: 1, c2: 1, r2: 1 }, { c1: 1, r1: 1, c2: 1, r2: 2 }])
    expect(st2.nb).toBe(2)
    expect(st2.somme).toBe(27)
  })

  it('gotoKey / gridDims', async () => {
    const { gotoKey, gridDims } = await import('../src/apps/taol/grid')
        expect(gotoKey('b12')).toBe('B12')
    expect(gotoKey('zz')).toBe(null)
    const sh: Sheet = { id: 's', name: 'F', cells: { C5: { v: 1 } } }
    expect(gridDims(sh)).toEqual({ maxC: 7, maxR: 9 })
    expect(gridDims(sh, 2, 3).maxC).toBe(2)
  })
})
