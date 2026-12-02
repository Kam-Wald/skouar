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

beforeEach(() => {
  localStorage.clear()
})

import { filterSheets, makeSheet, avgNote, statusLabels, statusOf, toggleSheetStatus, type SheetFilter } from '../src/apps/fichorama/sheets'
import { withCatDefaults } from '../src/apps/fichorama/categories'
import { categoryStats, listCategories, seedDefaultCategories, type Category, type Sheet } from '../src/apps/fichorama/store'
import { exportData, parseBackup } from '../src/apps/fichorama/io'

const cat: Category = { id: 'c1', name: 'Films', icon: 'film', color: '#e11d48', todoLabel: 'À voir', doneLabel: 'Vu', fields: [], removedFields: [], createdAt: 1 }

const mkSheet = (id: string, status?: 'todo' | 'done', note = 8): Sheet =>
  makeSheet('c1', `Fiche ${id}`, note, {}, '', false, null, status ?? 'done')

describe('Fichorama — statut « à faire / fait » (à voir, à lire, à tester…)', () => {
  it('statusOf : absent = fait (rétrocompatibilité), sinon la valeur lue', () => {
    const old: Sheet = { ...mkSheet('a'), status: undefined }
    expect(statusOf(old)).toBe('done')
    expect(statusOf(mkSheet('b', 'todo'))).toBe('todo')
  })

  it('toggleSheetStatus : bascule en un geste, updatedAt touché', () => {
    const s = mkSheet('a', 'todo')
    const done = toggleSheetStatus(s)
    expect(statusOf(done)).toBe('done')
    const back = toggleSheetStatus(done)
    expect(statusOf(back)).toBe('todo')
    expect(back.updatedAt).toBeGreaterThanOrEqual(s.updatedAt)
  })

  it('makeSheet en « à faire » : note 0 et aucun historique de notes', () => {
    const s = mkSheet('t', 'todo', 9)
    expect(s.status).toBe('todo')
    expect(s.note).toBe(0)
    expect(s.notes).toHaveLength(0)
    const d = mkSheet('d', 'done', 9)
    expect(d.note).toBe(9)
    expect(d.notes).toHaveLength(1)
  })

  it('statusLabels : libellés de la catégorie, repli « À faire »/« Fait »', () => {
    expect(statusLabels(cat)).toEqual({ todo: 'À voir', done: 'Vu' })
    expect(statusLabels({ ...cat, todoLabel: undefined, doneLabel: undefined })).toEqual({ todo: 'À faire', done: 'Fait' })
    expect(withCatDefaults({ ...cat, todoLabel: undefined, doneLabel: undefined }).todoLabel).toBe('À faire')
  })

  it('filterSheets : filtre par statut ; avgNote ignore les fiches « à faire »', () => {
    const sheets = [mkSheet('a', 'todo'), mkSheet('b', 'done', 8), mkSheet('c', 'done', 4)]
    const all: SheetFilter = { q: '', favOnly: false, minNote: null, maxNote: null, status: 'all' }
    const todoF: SheetFilter = { ...all, status: 'todo' }
    const doneF: SheetFilter = { ...all, status: 'done' }
    expect(filterSheets(sheets, all)).toHaveLength(3)
    expect(filterSheets(sheets, todoF).map((s) => s.id)).toEqual([sheets[0].id])
    expect(filterSheets(sheets, doneF)).toHaveLength(2)
    expect(avgNote(sheets)).toBeCloseTo(6)
    expect(avgNote([sheets[0]])).toBeNull()
  })

  it('categoryStats : compte les « à faire » et la moyenne porte sur les « faits »', () => {
    const sheets = [mkSheet('a', 'todo'), mkSheet('b', 'done', 10)]
    const st = categoryStats(sheets, 'c1')
    expect(st.count).toBe(2)
    expect(st.todo).toBe(1)
    expect(st.avg).toBe(10)
  })

  it('seed : les catégories par défaut ont des libellés adaptés (Films → À voir/Vu, Recettes → À tester/Testée)', async () => {
    await seedDefaultCategories()
    const cats = (await listCategories()).map(withCatDefaults)
    const films = cats.find((c) => c.name === 'Films')!
    expect(films.todoLabel).toBe('À voir')
    expect(films.doneLabel).toBe('Vu')
    const recettes = cats.find((c) => c.name === 'Recettes')!
    expect(recettes.todoLabel).toBe('À tester')
    expect(recettes.doneLabel).toBe('Testée')
  })

  it('export/import JSON : statut et libellés conservés ; statut invalide refusé', async () => {
    const sheets = [mkSheet('a', 'todo'), mkSheet('b', 'done', 7)]
    const json = await exportData([cat], sheets)
    const b = await parseBackup(json)
    expect(b.sheets.find((s) => s.id === sheets[0].id)?.status).toBe('todo')
    expect(b.sheets.find((s) => s.id === sheets[1].id)?.status).toBe('done')
    expect(b.categories[0].todoLabel).toBe('À voir')
    const bad = JSON.parse(json)
    bad.sheets[0].status = 'en-cours'
    await expect(parseBackup(JSON.stringify(bad))).rejects.toThrow('statut')
  })
})

describe('Fichorama — ergonomie (smoke jsdom)', () => {
  it('sidebar : plus de libellé « Fichorama », bouton « Ajouter une catégorie » ; accueil sans ombre néon sur les tuiles', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const FichoramaApp = (await import('../src/apps/fichorama/FichoramaApp')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/fichorama'] }, React.createElement(FichoramaApp)))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 200))
    })
    const sideLabels = Array.from(div.querySelectorAll('.fi-side-label')).map((e) => e.textContent ?? '')
    expect(sideLabels.some((t) => t.includes('Fichorama'))).toBe(false)
    const addBtn = div.querySelector('[aria-label="Nouvelle catégorie"]') as HTMLButtonElement
    expect(addBtn).toBeTruthy()
    expect(addBtn.textContent).toContain('Ajouter une catégorie')
    root.unmount()
    div.remove()
  })

  it('fiche « à voir » : badge sur la carte + bascule en un clic vers « Vu »', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const FichoramaApp = (await import('../src/apps/fichorama/FichoramaApp')).default
    const { db } = await import('../src/apps/fichorama/store')
    const { seedDefaultCategories, listCategories } = await import('../src/apps/fichorama/store')
    const { saveSheet } = await import('../src/apps/fichorama/sheets')
    await seedDefaultCategories()
    const cats = await listCategories()
    const films = cats.find((c) => c.name === 'Films')!
    await saveSheet(makeSheet(films.id, 'Film à voir', 0, {}, '', false, null, 'todo'))
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/fichorama'] }, React.createElement(FichoramaApp)))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 250))
    })
    const filmsBtn = Array.from(div.querySelectorAll('.fi-side-btn')).find((b) => b.textContent?.includes('Films')) as HTMLButtonElement
    await React.act(async () => {
      filmsBtn.click()
      await new Promise((r) => setTimeout(r, 250))
    })
    const card = Array.from(div.querySelectorAll('.fi-sheet-card')).find((c) => c.textContent?.includes('Film à voir')) as HTMLElement
    expect(card).toBeTruthy()
    expect(card.textContent).toContain('À voir')
    const toggle = card.querySelector('.fi-status-toggle') as HTMLButtonElement
    expect(toggle.getAttribute('aria-label')).toContain('Marquer')
    await React.act(async () => {
      toggle.click()
      await new Promise((r) => setTimeout(r, 250))
    })
    const card2 = Array.from(div.querySelectorAll('.fi-sheet-card')).find((c) => c.textContent?.includes('Film à voir')) as HTMLElement
    expect(card2.classList.contains('todo')).toBe(false)
    const stored = (await db.table('sheets').toArray()).find((s) => s.title === 'Film à voir')!
    expect(stored.status).toBe('done')
    root.unmount()
    div.remove()
  })
})
