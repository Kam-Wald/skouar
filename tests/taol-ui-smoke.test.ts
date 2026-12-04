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

const flush = async (React: typeof import('react'), ms = 90) =>
  React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

async function renderApp() {
  const store = await import('../src/apps/taol/store')
  await store.db.table('kv').clear()
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const TaolApp = (await import('../src/apps/taol/TaolApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/taol'] }, React.createElement(TaolApp)))
  })
  await flush(React, 150)
  return { React, root, div }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

describe('Taol — UI : sidebar de structure + ruban à onglets + grille pleine largeur (smoke jsdom, CDC §12.A)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('sidebar remplie (classeurs + feuilles), ruban à 5 onglets, navigation onglets, grille dans la zone conteneur', async () => {
    const { React, root, div } = await renderApp()

    const aside = div.querySelector('aside.blocs-sidebar') as HTMLElement
    expect(aside).toBeTruthy()
    expect(aside.textContent).toContain('Classeurs')
    expect(aside.textContent).toContain('Feuilles')
    expect(btn(aside, 'Classeur Classeur 1')).toBeTruthy()
    expect(btn(aside, 'Feuille Feuil 1')).toBeTruthy()
    expect(btn(aside, 'Nouveau classeur')).toBeTruthy()

    const tabs = Array.from(div.querySelectorAll('.tl-ribbon-tab')).map((b) => b.textContent)
    expect(tabs).toEqual(['Accueil', 'Insertion', 'Données', 'Style', 'Affichage'])

    expect(btn(div, 'Gras')).toBeTruthy()
    expect(btn(div, 'Graphique sur la sélection')).toBeFalsy()
    await click(React, btn(div, 'Onglet Insertion')!)
    await flush(React, 40)
    expect(btn(div, 'Graphique sur la sélection')).toBeTruthy()
    expect(btn(div, 'Gras')).toBeFalsy()
    await click(React, btn(div, 'Onglet Données')!)
    await flush(React, 40)
    expect(btn(div, 'Exporter la feuille active en CSV')).toBeTruthy()
    expect(btn(div, 'Rechercher dans la feuille ou le classeur')).toBeTruthy()
    await click(React, btn(div, 'Onglet Style')!)
    await flush(React, 40)
    expect(btn(div, 'Fusionner la sélection')).toBeTruthy()
    expect(btn(div, 'Mise en forme conditionnelle')).toBeTruthy()
    await click(React, btn(div, 'Onglet Affichage')!)
    await flush(React, 40)
    expect(btn(div, 'Figer les volets à la cellule active')).toBeTruthy()
    expect(btn(div, 'Historique des versions du classeur')).toBeTruthy()
    expect(btn(div, 'Imprimer ou exporter en PDF')).toBeTruthy()
    await click(React, btn(div, 'Onglet Accueil')!)
    await flush(React, 40)
    expect(btn(div, 'Gras')).toBeTruthy()

    const zone = div.querySelector('.tl-grid-zone') as HTMLElement
    expect(zone).toBeTruthy()
    expect(zone.querySelector('.tl-grid-wrap table.tl-grid')).toBeTruthy()
    expect(zone.querySelectorAll('.tl-grid thead th.tl-colth').length).toBe(26)
    expect(zone.querySelectorAll('.tl-grid tbody tr').length).toBe(40)

    await click(React, btn(div, 'Nouvelle feuille')!)
    await flush(React, 60)
    expect(btn(aside, 'Feuille Feuil 2')).toBeTruthy()

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)
})
