// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import * as store from '../src/apps/skrid/store'

describe('skrid store — multi-livres (CDC 4.F)', () => {
  beforeEach(async () => {
    await store.clearAll()
  })

  it('migration non destructive : kv state seule → livre par défaut, state conservée', async () => {
    const old: store.SkridState = { bookTitle: 'Vieux livre', docs: [{ id: 'd1', title: 'Chapitre 1', content: '<p>x</p>', updatedAt: 1 }], currentId: 'd1' }
    await store.db.kv.put({ key: 'state', value: old })
    const { books, currentBookId } = await store.loadBooks()
    expect(books.length).toBe(1)
    expect(books[0].title).toBe('Vieux livre')
    expect(currentBookId).toBe(books[0].id)
    const st = await store.db.kv.get('state')
    expect((st!.value as store.SkridState).docs[0].id).toBe('d1')
    expect((st!.value as store.SkridState).bookTitle).toBe('Vieux livre')
  })

  it('premier lancement : seed Mon livre + Chapitre 1 persisté', async () => {
    const { books, currentBookId } = await store.loadBooks()
    expect(books.length).toBe(1)
    const st = await store.loadSkrid()
    expect(st.bookTitle).toBe('Mon livre')
    expect(st.docs[0].title).toBe('Chapitre 1')
    expect(currentBookId).toBe(books[0].id)
  })

  it('createBook : page blanche (4.G), switch aller-retour sans perte', async () => {
    await store.loadBooks()
    const first = (await store.loadBooks()).currentBookId!
    await store.saveSkrid({ ...(await store.loadSkrid()), docs: [...(await store.loadSkrid()).docs, { id: 'p2', title: 'Page 2', content: '<p>texte</p>', updatedAt: 2 }], currentId: 'p2' })
    const nid = await store.createBook('Récit')
    const { books, currentBookId } = await store.loadBooks()
    expect(books.length).toBe(2)
    expect(currentBookId).toBe(nid)
    const st = await store.loadSkrid()
    expect(st.bookTitle).toBe('Récit')
    expect(st.docs.length).toBe(1)
    expect(st.docs[0].title).toBe('Page 1')
    expect(st.docs[0].content).toBe('<p></p>')
    expect(st.docs[0].kind).toBeUndefined()
    await store.switchBook(first)
    const back = await store.loadSkrid()
    expect(back.docs.some((d) => d.id === 'p2' && d.content === '<p>texte</p>')).toBe(true)
  })

  it('renameBook : métadonnée + état du livre courant', async () => {
    const { currentBookId } = await store.loadBooks()
    await store.renameBook(currentBookId!, 'Nouveau titre')
    expect((await store.loadBooks()).books[0].title).toBe('Nouveau titre')
    expect((await store.loadSkrid()).bookTitle).toBe('Nouveau titre')
  })

  it('duplicateBook : ids réassignés, parentId remappés, contenu identique', async () => {
    await store.loadBooks()
    const st = await store.loadSkrid()
    const child = { id: 'c1', title: 'Sous', content: '<p>s</p>', parentId: st.docs[0].id, kind: 'chapter' as const, updatedAt: 2 }
    await store.saveSkrid({ ...st, docs: [...st.docs, child] })
    const nid = await store.duplicateBook((await store.loadBooks()).currentBookId!)
    const copy = await store.loadSkrid()
    expect((await store.loadBooks()).currentBookId).toBe(nid)
    expect(copy.bookTitle).toBe('Mon livre (copie)')
    expect(copy.docs.length).toBe(2)
    expect(copy.docs.every((d) => d.id !== 'c1' && d.id !== st.docs[0].id)).toBe(true)
    const c = copy.docs.find((d) => d.title === 'Sous')!
    expect(c.kind).toBe('chapter')
    expect(c.parentId).toBe(copy.docs.find((d) => d.title === 'Chapitre 1')!.id)
  })

  it('deleteBook : retire le livre, bascule sur un autre ; restoreBook réinjecte', async () => {
    await store.loadBooks()
    const first = (await store.loadBooks()).currentBookId!
    const nid = await store.createBook('À supprimer')
    const removed = await store.deleteBook(nid)
    expect(removed?.bookTitle).toBe('À supprimer')
    const { books, currentBookId } = await store.loadBooks()
    expect(books.length).toBe(1)
    expect(currentBookId).toBe(first)
    expect(await store.db.kv.get(`book:${nid}`)).toBeUndefined()
    await store.restoreBook(nid, removed!)
    expect((await store.loadBooks()).books.length).toBe(2)
    expect(await store.db.kv.get(`book:${nid}`)).toBeTruthy()
  })

  it('deleteBook du dernier livre : reseed Mon livre', async () => {
    const { currentBookId } = await store.loadBooks()
    await store.deleteBook(currentBookId!)
    const st = await store.loadSkrid()
    expect(st.bookTitle).toBe('Mon livre')
    expect(st.docs[0].title).toBe('Chapitre 1')
  })
})
