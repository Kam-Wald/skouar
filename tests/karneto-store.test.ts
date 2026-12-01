// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import Dexie from 'dexie'
import { db, migrateLegacy, newPage, openWorkspace, readLegacy, savePage } from '../src/apps/blocs/store'
import type { BlocsState, Page } from '../src/apps/blocs/types'

beforeAll(() => vi.stubGlobal('crypto', webcrypto))
afterEach(async () => {
  localStorage.clear()
  await db.table('pages').clear()
  await db.table('kv').clear()
  await Dexie.delete('skouar')
})

it('copie la source v1 et les historiques, garde les identifiants et ignore une relance identique', async () => {
  const historical = new Dexie('skouar')
  historical.version(1).stores({ kv: 'key' })
  const root = newPage()
  const child: Page = {
    ...newPage(),
    parentId: root.id,
    tags: ['Travail'],
    blocks: [{ id: 'media-v1', type: 'image', text: '', src: 'data:image/png;base64,AAAA' }]
  }
  const state: BlocsState = { currentPageId: child.id, pages: [root, child] }
  await historical.table('kv').bulkPut([
    { key: 'blocs', value: state },
    { key: 'hist:past', value: [state] }
  ])
  historical.close()

  const source = await readLegacy()
  expect(source?.past).toEqual([state])
  await migrateLegacy(source!)
  await migrateLegacy(source!)
  expect(await openWorkspace()).toEqual({ pages: expect.arrayContaining([root, child]), currentId: child.id, recovery: null })
  expect((await readLegacy())?.state).toEqual(state)
  expect((await db.table('kv').get('hist:past')).value).toEqual([state])
})

it('identifie une ancienne source arrivée après création et préserve le travail courant', async () => {
  const current = newPage()
  await savePage(current)
  const legacy = { pages: [newPage()], currentPageId: null }
  localStorage.setItem('skouar:blocs:v1', JSON.stringify(legacy))
  const workspace = await openWorkspace()
  expect(workspace.recovery?.state).toEqual(legacy)
  await expect(migrateLegacy(workspace.recovery!)).rejects.toThrow('contient déjà des pages')
  expect(await db.table('pages').toArray()).toEqual([current])
})

it('refuse une source illisible sans modifier la destination', async () => {
  const current = newPage()
  await savePage(current)
  localStorage.setItem('skouar:blocs:v1', '{"pages":[null]}')
  await expect(openWorkspace()).rejects.toThrow('Page Karneto illisible')
  expect(await db.table('pages').get(current.id)).toEqual(current)
})

it('ajoute une source après confirmation sans remplacer le travail courant', async () => {
  const working = newPage()
  const legacy = newPage()
  await savePage(working)
  await migrateLegacy({ state: { pages: [legacy], currentPageId: legacy.id }, past: [], future: [] }, true)
  expect(await db.table('pages').toArray()).toEqual(expect.arrayContaining([working, legacy]))
})

it('rejette un conflit historique sans copier partiellement les pages', async () => {
  const working = newPage()
  await savePage(working)
  await expect(migrateLegacy({
    state: { pages: [newPage(), { ...working, title: 'Source historique' }], currentPageId: working.id },
    past: [],
    future: []
  }, true)).rejects.toThrow('mêmes identifiants')
  expect(await db.table('pages').toArray()).toEqual([working])
})
