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
  sessionStorage.clear()
})

import { ensureIndex, searchGlobal, invalidateSearchIndex, processTerm } from '../src/shared/search/engine'

const seed = async (): Promise<void> => {
  const kdb = (await import('../src/apps/blocs/store')).db
  await kdb.table('pages').bulkPut([
    { id: 'p1', title: 'Assurance habitation', tags: ['admin', 'maison'], updatedAt: 100, blocks: [{ id: 'b1', type: 'paragraph', text: 'Comparer les garanties vol, dégâts des eaux et responsabilité civile.' }] },
    { id: 'p2', title: 'Courses', updatedAt: 50, blocks: [{ id: 'b2', type: 'paragraph', text: 'Lait, œufs, pain complet' }] },
    { id: 'p3', title: 'Contrat résilié', updatedAt: 200, deletedAt: 200, blocks: [] }
  ] as never[])
  const mdb = (await import('../src/apps/marge/store')).db
  await mdb.table('docs').bulkPut([
    { id: 'd1', title: 'Contrat assurance habitation 2024.pdf', pages: 12, updatedAt: 300, data: new Blob([new Uint8Array([1])]) },
    { id: 'd2', title: 'Recette tarte aux pommes', pages: 1, updatedAt: 10, data: new Blob([new Uint8Array([2])]) }
  ] as never[])
}

describe('L1 — recherche globale MiniSearch (Karneto + Marge)', () => {
  it('processTerm : insensible aux accents et à la casse', () => {
    expect(processTerm('Café')).toBe('cafe')
    expect(processTerm('ÉLÉPHANT')).toBe('elephant')
  })

  it('recherche exacte « assurance habitation » : note Karneto + document Marge, avec routes ouvrables', async () => {
    await seed()
    invalidateSearchIndex()
    const r = await searchGlobal('assurance habitation')
    const titles = r.hits.map((h) => h.doc.title)
    expect(titles).toContain('Assurance habitation')
    expect(titles).toContain('Contrat assurance habitation 2024.pdf')
    const k = r.hits.find((h) => h.doc.appId === 'karneto')!
    expect(k.doc.route).toBe('/app/karneto?page=p1')
    expect(k.doc.excerpt).toContain('garanties vol')
    const m = r.hits.find((h) => h.doc.appId === 'marge')!
    expect(m.doc.route).toBe('/app/marge?doc=d1')
    expect(m.doc.appLabel).toBe('Marge')
    expect(r.unavailable).toEqual([])
  })

  it('sans accents / avec accents : « cafe » et « café » mènent au même contenu (requête sans accent)', async () => {
    await seed()
    const kdb = (await import('../src/apps/blocs/store')).db
    await kdb.table('pages').put({ id: 'p4', title: 'Journal', updatedAt: 300, blocks: [{ id: 'b4', type: 'paragraph', text: 'Un café au lait le matin' }] } as never)
    invalidateSearchIndex()
    const r = await searchGlobal('cafe')
    expect(r.hits.some((h) => h.doc.excerpt.includes('café au lait'))).toBe(true)
    const r2 = await searchGlobal('café')
    expect(r2.hits.some((h) => h.doc.excerpt.includes('café au lait'))).toBe(true)
  })

  it('faute de frappe légère retrouvée (fuzzy), pertinence titre > extrait', async () => {
    await seed()
    invalidateSearchIndex()
    const r = await searchGlobal('assurence habitation')
    expect(r.hits.length).toBeGreaterThan(0)
    expect(r.hits[0].doc.title).toContain('Assurance habitation')
  })

  it('corbeille exclue + mise à jour après suppression (signature)', async () => {
    await seed()
    invalidateSearchIndex()
    let r = await searchGlobal('résilié')
    expect(r.hits.some((h) => h.doc.id === 'karneto:p3')).toBe(false)
    const kdb = (await import('../src/apps/blocs/store')).db
    await kdb.table('pages').delete('p1')
    r = await searchGlobal('assurance habitation')
    expect(r.hits.some((h) => h.doc.id === 'karneto:p1')).toBe(false)
    expect(r.hits.some((h) => h.doc.appId === 'marge')).toBe(true)
  })

  it('ensureIndex : pas de reconstruction si rien n’a changé', async () => {
    await seed()
    invalidateSearchIndex()
    const a = await ensureIndex()
    expect(a.rebuilt).toBe(true)
    const b = await ensureIndex()
    expect(b.rebuilt).toBe(false)
  })
})

describe('L1 — overlay de recherche (smoke jsdom)', () => {
  it('s’ouvre depuis le launcher, retrouve la requête mémorisée et affiche les résultats avec leur appli', async () => {
    await seed()
    invalidateSearchIndex()
    sessionStorage.setItem('skouar:gsearch:q', 'assurance')
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const LauncherHome = (await import('../src/launcher/LauncherHome')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MemoryRouter, { initialEntries: ['/'] }, React.createElement(LauncherHome)))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 120))
    })
    const btn = Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label')?.includes('Rechercher dans toutes les données')) as HTMLButtonElement
    expect(btn).toBeTruthy()
    await React.act(async () => {
      btn.click()
      await new Promise((r) => setTimeout(r, 800))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 1500))
    })
    const overlay = div.querySelector('.gsearch-overlay')
    expect(overlay).toBeTruthy()
    const input = overlay!.querySelector('.gsearch-input') as HTMLInputElement
    expect(input.value).toBe('assurance')
    let items: Element[] = []
    for (let i = 0; i < 40 && items.length === 0; i++) {
      await React.act(async () => {
        await new Promise((r) => setTimeout(r, 250))
      })
      items = Array.from(div.querySelectorAll('.gsearch-item'))
    }
    expect(items.length).toBeGreaterThan(0)
    const texts = items.map((i) => i.textContent ?? '')
    expect(texts.some((t) => t.includes('Karneto') && t.includes('Assurance habitation'))).toBe(true)
    expect(texts.some((t) => t.includes('Marge'))).toBe(true)
    const first = items[0] as HTMLButtonElement
    await React.act(async () => {
      first.click()
      await new Promise((r) => setTimeout(r, 100))
    })
    expect(div.querySelector('.gsearch-overlay')).toBeNull()
    root.unmount()
    div.remove()
  })
})
