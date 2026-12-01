// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, expect, it } from 'vitest'
import { csvPreview, fromCsv } from '../src/apps/blocs/databaseModel'
import { computedCell } from '../src/apps/blocs/fields'
import { parseMarkdown } from '../src/apps/blocs/markdown'
import { db, newPage, savePage } from '../src/apps/blocs/store'
import { listVersions, restoreVersion, saveWithVersion, stepHistory } from '../src/apps/blocs/versions'
import { budgetTemplate, instantiateTemplate, workspaceGraph, workspaceSearch } from '../src/apps/blocs/workspaceLogic'
import { parseWorkspace, restoreWorkspace } from '../src/apps/blocs/workspaceBackup'

afterEach(async () => {
  for (const table of db.tables) await table.clear()
})

it('importe un CSV avec accents, virgules décimales et cellules multilignes', () => {
  const csv = fromCsv(csvPreview('Budget.csv', 'Catégorie;Montant;Note\r\nÉpargne;12,5;"A\nB"\r\nCourant;;Vide'))
  const [, amount, note] = csv.columns
  expect(amount.type).toBe('number')
  expect(csv.rows[0].cells[amount.id]).toBe(12.5)
  expect(csv.rows[1].cells[amount.id]).toBeNull()
  expect(csv.rows[0].cells[note.id]).toBe('A\nB')
})

it('instancie le budget et calcule le reste avec les propriétés de la ligne', () => {
  const db = instantiateTemplate(budgetTemplate).blocks.find((block) => block.db)?.db!
  const [, , budget, spent, result] = db.columns
  expect(db.view).toBe('board')
  expect(computedCell(db, { id: 'row', cells: { [budget.id]: 75, [spent.id]: 23 } }, result, [])).toBe('52')
})

it('retrouve un texte imbriqué et garde un lien après renommage', () => {
  const source = newPage()
  const target = { ...newPage(), title: 'Nouveau titre' }
  source.blocks[0].text = '[[Ancien titre]]'
  source.blocks[0].wikiPageIds = [target.id]
  expect(workspaceGraph([source, target]).edges).toEqual([{ from: source.id, to: target.id, label: '' }])
  expect(workspaceSearch([source, target], 'ancien')).toHaveLength(1)
})

it('restaure une version avec un point de récupération et persiste annuler / rétablir', async () => {
  const before = newPage()
  await savePage(before)
  await saveWithVersion({ ...before, title: 'Texte modifié' }, true)
  expect((await stepHistory(before.id, 'undo'))?.title).toBe(before.title)
  expect((await stepHistory(before.id, 'redo'))?.title).toBe('Texte modifié')
  const [version] = await listVersions(before.id)
  await restoreVersion(version)
  expect((await db.table('pages').get(before.id)).title).toBe(before.title)
  expect((await listVersions(before.id)).some((row) => row.recovery && row.page.title === 'Texte modifié')).toBe(true)
})

it('prévalide une sauvegarde JSON et restaure les binaires avec leurs références', async () => {
  const page = newPage()
  page.blocks = [{ id: 'b', type: 'file', text: '', src: 'local:media' }]
  const json = { app: 'skouar-karneto', version: 1, pages: [page], metadata: [], versions: [],
    media: [{ id: 'media', bytes: 'QUJD', type: 'text/plain' }] }
  await expect(restoreWorkspace(parseWorkspace(JSON.stringify(json)))).resolves.toBeUndefined()
  expect(Array.from((await db.table('media').get('media')).bytes)).toEqual([65, 66, 67])
  expect((await db.table('pages').get(page.id)).blocks[0].src).toBe('local:media')
  expect(() => parseWorkspace(JSON.stringify({ ...json, media: [{ id: 'media', type: 'text/plain', bytes: '!' }] }))).toThrow()
  expect(await db.table('pages').count()).toBe(1)
})

it('traite le balisage provenant du Markdown comme du texte', () => {
  const imported = parseMarkdown('# Titre\n<img src="externe">', 'Sans titre')
  expect(imported.title).toBe('Titre')
  expect(imported.blocks.some((block) => block.text.includes('&lt;img'))).toBe(true)
})

it('purge les pages expirées en conservant les branches encore actives', async () => {
  const root = newPage()
  const expired = { ...newPage(), parentId: root.id, deletedAt: Date.now() - 31 * 86400000 }
  const child = { ...newPage(), parentId: expired.id }
  await db.table('pages').bulkPut([root, expired, child])
  const { pruneTrash } = await import('../src/apps/blocs/store')
  await pruneTrash()
  expect(await db.table('pages').get(expired.id)).toBeUndefined()
  expect((await db.table('pages').get(child.id)).parentId).toBe(root.id)
})
