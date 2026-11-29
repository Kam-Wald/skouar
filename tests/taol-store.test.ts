// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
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

async function fresh() {
  const store = await import('../src/apps/taol/store')
  await store.db.table('kv').clear()
  return store
}

describe('Taol — store : seed, migration v1 non destructive, CRUD classeurs, kvOf (CDC §4/§13)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
  })

  it('loadState sur base vide → seed Classeur 1 / Feuil 1 (Ana 15, Tom 12, B4=MOYENNE) persisté', async () => {
    const store = await fresh()
    const st = await store.loadState()
    expect(st.failed).toBe(false)
    expect(st.wbs.length).toBe(1)
    expect(st.wbs[0].name).toBe('Classeur 1')
    expect(st.activeId).toBe(st.wbs[0].id)
    const sh = st.wbs[0].sheets[0]
    expect(sh.name).toBe('Feuil 1')
    expect(sh.cells.A2?.v).toBe('Ana')
    expect(sh.cells.B2?.v).toBe(15)
    expect(sh.cells.B3?.v).toBe(12)
    expect(sh.cells.B4?.f).toBe('MOYENNE(B2:B3)')
    const again = await store.listWorkbooks()
    expect(again.length).toBe(1)
    expect((await store.kv.loadKV<string>('taol:activeWb'))).toBe(st.wbs[0].id)
  })

  it('migration v1 : clé workbook → premier classeur, sans toucher à l’ancienne clé, idempotente', async () => {
    const store = await fresh()
    const v1 = {
      sheets: [{ id: 's1', name: 'Notes', cells: { A1: { v: 'x' }, B1: { v: 42 } } }],
      activeSheetId: 's1',
      activeCell: 'B1'
    }
    await store.kv.saveKV('workbook', v1)
    const st = await store.loadState()
    expect(st.wbs.length).toBe(1)
    expect(st.wbs[0].name).toBe('Classeur 1')
    expect(st.wbs[0].sheets[0].name).toBe('Notes')
    expect(st.wbs[0].sheets[0].cells.B1?.v).toBe(42)
    expect(st.wbs[0].activeCell).toBe('B1')
    expect(await store.kv.loadKV('workbook')).toEqual(v1)
    expect(await store.kv.loadKV<string>('taol:migratedV1')).toBe('1')
    const st2 = await store.loadState()
    expect(st2.wbs.length).toBe(1)
  })

  it('CRUD classeurs : create / save / order / active / delete', async () => {
    const store = await fresh()
    const st = await store.loadState()
    const w1 = st.wbs[0]
    const w2 = await store.createWorkbook('Budget')
    expect(w2.name).toBe('Budget')
    expect(w2.sheets[0].cells).toEqual({})
    await store.saveWorkbookNow({ ...w2, activeCell: 'C3' })
    const list = await store.listWorkbooks()
    expect(list.map((w) => w.name).sort()).toEqual(['Budget', 'Classeur 1'])
    expect(list.find((w) => w.id === w2.id)?.activeCell).toBe('C3')
    await store.setActiveWb(w2.id)
    expect(await store.kv.loadKV<string>('taol:activeWb')).toBe(w2.id)
    await store.deleteWorkbook(w2.id)
    expect((await store.listWorkbooks()).map((w) => w.id)).toEqual([w1.id])
    expect(await store.kv.loadKV<string>('taol:activeWb')).toBe(w1.id)
    expect(await store.kv.loadKV('wb:' + w2.id)).toBeUndefined()
  })

  it('saveWorkbookDebounced écrit après ~400 ms', async () => {
    const store = await fresh()
    const st = await store.loadState()
    const wb = { ...st.wbs[0], activeCell: 'D9' }
    store.saveWorkbookDebounced(wb)
    await new Promise((r) => setTimeout(r, 550))
    const list = await store.listWorkbooks()
    expect(list[0].activeCell).toBe('D9')
  })
})
