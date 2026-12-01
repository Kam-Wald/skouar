// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function fresh() {
  const store = await import('../src/apps/taol/store')
  await store.flushAllSaves()
  await store.db.table('kv').clear()
  return store
}

describe('Taol — lot 2 : sauvegardes isolées par classeur, coordonnées avec les suppressions, statut réel', () => {
  beforeEach(async () => {
    await fresh()
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    const store = await import('../src/apps/taol/store')
    await store.flushAllSaves()
    await store.db.table('kv').clear()
  })

  it('deux classeurs modifiés à moins de 400 ms : les deux valeurs sont écrites (critère 3)', async () => {
    const store = await fresh()
    const st = await store.loadState()
    const a = st.wbs[0]
    const b = await store.createWorkbook('Second')
    const a2 = { ...a, sheets: [{ ...a.sheets[0], cells: { ...a.sheets[0].cells, A2: { v: 'Zoé' } } }] }
    const b2 = { ...b, sheets: [{ ...b.sheets[0], cells: { A1: { v: 'HELLO' } } }] }
    store.saveWorkbookDebounced(a2)
    store.saveWorkbookDebounced(b2)
    await sleep(500)
    const ra = await store.kv.loadKV<{ sheets: { cells: Record<string, { v?: unknown }> }[] }>(store.wbKey(a.id))
    const rb = await store.kv.loadKV<{ sheets: { cells: Record<string, { v?: unknown }> }[] }>(store.wbKey(b.id))
    expect(ra!.sheets[0].cells.A2?.v).toBe('Zoé')
    expect(rb!.sheets[0].cells.A1?.v).toBe('HELLO')
  })

  it('modifications rapides du même classeur : seule la plus récente est écrite', async () => {
    const store = await fresh()
    const st = await store.loadState()
    const w = st.wbs[0]
    store.saveWorkbookDebounced({ ...w, name: 'v1' })
    store.saveWorkbookDebounced({ ...w, name: 'v2' })
    store.saveWorkbookDebounced({ ...w, name: 'v3' })
    await store.flushAllSaves()
    const r = await store.kv.loadKV<{ name: string }>(store.wbKey(w.id))
    expect(r!.name).toBe('v3')
  })

  it('modifié puis supprimé pendant l’attente (timer) : le classeur reste supprimé (critère 4)', async () => {
    const store = await fresh()
    const st = await store.loadState()
    const w = st.wbs[0]
    store.saveWorkbookDebounced({ ...w, name: 'MODIFIÉ' })
    await store.deleteWorkbook(w.id)
    await store.flushAllSaves()
    await sleep(500)
    expect(await store.kv.loadKV(store.wbKey(w.id))).toBeUndefined()
    const st2 = await store.loadState()
    expect(st2.wbs.find((x) => x.id === w.id)).toBeUndefined()
  })

  it('supprimé pendant qu’une écriture est en vol : la ligne n’est pas recréée après coup (critère 4)', async () => {
    const store = await fresh()
    const st = await store.loadState()
    const w = st.wbs[0]
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    const orig = store.kv.saveKV.bind(store.kv)
    vi.spyOn(store.kv, 'saveKV').mockImplementation((k: string, v: unknown) => {
      if (k === store.wbKey(w.id)) return gate.then(() => orig(k, v))
      return orig(k, v)
    })
    store.saveWorkbookDebounced({ ...w, name: 'EN VOL' })
    await sleep(450)
    await store.deleteWorkbook(w.id)
    release()
    await store.flushAllSaves()
    await sleep(50)
    expect(await store.kv.loadKV(store.wbKey(w.id))).toBeUndefined()
    const st2 = await store.loadState()
    expect(st2.wbs.find((x) => x.id === w.id)).toBeUndefined()
  })

  it('écriture en échec : statut error, brouillon conservé, retry → saved avec la dernière version (critère 5)', async () => {
    const store = await fresh()
    const st = await store.loadState()
    const w = st.wbs[0]
    const events: string[] = []
    const off = store.onSaveStatus((id, s) => {
      if (id === w.id) events.push(s)
    })
    let fail = true
    const orig = store.kv.saveKV.bind(store.kv)
    vi.spyOn(store.kv, 'saveKV').mockImplementation((k: string, v: unknown) => {
      if (k === store.wbKey(w.id) && fail) return Promise.reject(new Error('quota'))
      return orig(k, v)
    })
    store.saveWorkbookDebounced({ ...w, name: 'V1' })
    await sleep(450)
    expect(events).toContain('error')
    expect((await store.kv.loadKV<{ name: string }>(store.wbKey(w.id)))!.name).toBe('Classeur 1')
    fail = false
    store.saveWorkbookDebounced({ ...w, name: 'V2' })
    await sleep(450)
    const r = await store.kv.loadKV<{ name: string }>(store.wbKey(w.id))
    expect(r!.name).toBe('V2')
    expect(events.filter((s) => s === 'saved').length).toBe(1)
    expect(await store.retrySave(w.id)).toBe(true)
    off()
  })

  it('modification plus récente pendant une écriture en vol : reste « saving » puis « saved » sur la plus récente', async () => {
    const store = await fresh()
    const st = await store.loadState()
    const w = st.wbs[0]
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    const orig = store.kv.saveKV.bind(store.kv)
    vi.spyOn(store.kv, 'saveKV').mockImplementation((k: string, v: unknown) => {
      if (k === store.wbKey(w.id)) return gate.then(() => orig(k, v))
      return orig(k, v)
    })
    const events: string[] = []
    const off = store.onSaveStatus((id, s) => {
      if (id === w.id) events.push(s)
    })
    store.saveWorkbookDebounced({ ...w, name: 'V1' })
    await sleep(450)
    store.saveWorkbookDebounced({ ...w, name: 'V2' })
    release()
    await sleep(600)
    expect(events).toEqual(['saving', 'saving', 'saved'])
    const r = await store.kv.loadKV<{ name: string }>(store.wbKey(w.id))
    expect(r!.name).toBe('V2')
    off()
  })

  it('lecture dégradée (order présent, classeurs illisibles) : failed=true et rien n’est écrasé', async () => {
    const store = await fresh()
    await store.kv.saveKV('taol:wbOrder', ['ghost'])
    await store.kv.saveKV('wb:ghost', 'pas-un-classeur')
    const st = await store.loadState()
    expect(st.failed).toBe(true)
    expect(await store.kv.loadKV('taol:wbOrder')).toEqual(['ghost'])
    expect(await store.kv.loadKV(store.wbKey(st.activeId))).toBeUndefined()
  })
})
