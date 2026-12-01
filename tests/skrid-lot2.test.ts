// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import * as store from '../src/apps/skrid/store'

describe('skrid store — lot 2 : écriture rattachée au livre, lecture protégée', () => {
  beforeEach(async () => {
    await store.clearAll()
    vi.restoreAllMocks()
  })

  it('saveSkridBook : écrit book:<id> + state si livre courant ; state intact si autre livre', async () => {
    const { currentBookId: a } = await store.loadBooks()
    const stA = await store.loadSkrid()
    const a2: store.SkridState = { ...stA, docs: [{ ...stA.docs[0], content: '<p>TEXTE A</p>' }] }
    await store.saveSkridBook(a, a2)
    expect(((await store.db.kv.get(`book:${a}`))!.value as store.SkridState).docs[0].content).toBe('<p>TEXTE A</p>')
    expect(((await store.db.kv.get('state'))!.value as store.SkridState).docs[0].content).toBe('<p>TEXTE A</p>')

    const b = await store.createBook('Livre B')
    const stB = await store.loadSkrid()
    await store.saveSkridBook(b, { ...stB, docs: [{ ...stB.docs[0], content: '<p>TEXTE B</p>' }] })
    expect(((await store.db.kv.get('state'))!.value as store.SkridState).docs[0].content).toBe('<p>TEXTE B</p>')

    const a3: store.SkridState = { ...a2, docs: [{ ...a2.docs[0], content: '<p>TEXTE A2</p>' }] }
    await store.saveSkridBook(a, a3, false)
    expect(((await store.db.kv.get(`book:${a}`))!.value as store.SkridState).docs[0].content).toBe('<p>TEXTE A2</p>')
    expect(((await store.db.kv.get('state'))!.value as store.SkridState).docs[0].content).toBe('<p>TEXTE B</p>')
  })

  it('switch rapide A→B→A : chaque livre retrouve son propre contenu', async () => {
    await store.loadBooks()
    const { currentBookId: a } = await store.loadBooks()
    const stA = await store.loadSkrid()
    await store.saveSkridBook(a, { ...stA, docs: [{ ...stA.docs[0], content: '<p>CONTENU A</p>' }] })
    const b = await store.createBook('Livre B')
    const stB = await store.loadSkrid()
    await store.saveSkridBook(b, { ...stB, docs: [{ ...stB.docs[0], content: '<p>CONTENU B</p>' }] })
    const backA = await store.switchBook(a)
    expect(backA!.docs[0].content).toBe('<p>CONTENU A</p>')
    const backB = await store.switchBook(b)
    expect(backB!.docs[0].content).toBe('<p>CONTENU B</p>')
    const backA2 = await store.switchBook(a)
    expect(backA2!.docs[0].content).toBe('<p>CONTENU A</p>')
  })

  it('loadSkridSafe : ok=true avec state valide ; ok=false si ligne illisible (rien d’écrit ensuite)', async () => {
    const ok0 = await store.loadSkridSafe()
    expect(ok0.ok).toBe(true)
    await store.db.kv.put({ key: 'state', value: { pas: 'un etat' } })
    const bad = await store.loadSkridSafe()
    expect(bad.ok).toBe(false)
    expect(Array.isArray(bad.state.docs)).toBe(true)
    expect((await store.db.kv.get('state'))!.value).toEqual({ pas: 'un etat' })
  })

  it('loadSkridSafe : ok=false si la lecture échoue (get rejeté) — le seed ne doit pas écraser', async () => {
    await store.db.kv.put({ key: 'state', value: { bookTitle: 'Vieux', docs: [{ id: 'd1', title: 'C1', content: '<p>vieux</p>', updatedAt: 1 }], currentId: 'd1' } })
    vi.spyOn(store.db.kv, 'get').mockRejectedValueOnce(new Error('idb down'))
    const r = await store.loadSkridSafe()
    expect(r.ok).toBe(false)
    vi.restoreAllMocks()
    expect(((await store.db.kv.get('state'))!.value as store.SkridState).bookTitle).toBe('Vieux')
  })
})
