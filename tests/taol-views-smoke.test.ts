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
  return { React, root, div, store }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement, init: MouseEventInit = {}): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
  })
}

const dblclick = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
  })
}

const ctxmenu = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
  })
}

const key = async (React: typeof import('react'), target: HTMLElement | Window, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const tabBtn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('.tl-tabs button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const TAIL = ['Cellule A5', 'Cellule A6', 'Cellule A7', 'Cellule A8', 'Cellule A9', 'Cellule A10']

const colAOrder = (div: HTMLElement): string[] =>
  Array.from(div.querySelectorAll('.tl-grid tbody tr')).map((tr) => tr.querySelector('td button')?.getAttribute('aria-label') ?? '')

describe('Taol — vues : tri/filtres, structure, feuilles, zoom, volets figés (smoke jsdom, CDC §8/§7.I)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('menu colonne : tri croissant (ordre d’affichage, clés A1 intactes) + effacer les tris + filtre multi-valeurs', async () => {
    const { React, root, div } = await renderApp()
    expect(colAOrder(div)).toEqual(['Cellule A1', 'Cellule A2', 'Cellule A3', 'Cellule A4', ...TAIL])

    await click(React, btn(div, 'Menu colonne B')!)
    await flush(React, 40)
    await click(React, btn(div, 'Trier B croissant')!)
    await flush(React, 60)
    expect(colAOrder(div)).toEqual(['Cellule A3', 'Cellule A4', 'Cellule A2', 'Cellule A1', ...TAIL])
    expect(btn(div, 'Cellule A3')?.textContent).toBe('Tom')
    expect(btn(div, 'Cellule B4')?.textContent).toBe('13.5')

    await click(React, btn(div, 'Menu colonne B')!)
    await flush(React, 40)
    await click(React, btn(div, 'Trier B décroissant')!)
    await flush(React, 60)
    expect(colAOrder(div)).toEqual(['Cellule A1', 'Cellule A2', 'Cellule A4', 'Cellule A3', ...TAIL])

    await click(React, btn(div, 'Menu colonne B')!)
    await flush(React, 40)
    await click(React, btn(div, 'Effacer les tris')!)
    await flush(React, 60)
    expect(colAOrder(div)).toEqual(['Cellule A1', 'Cellule A2', 'Cellule A3', 'Cellule A4', ...TAIL])

    await click(React, btn(div, 'Menu colonne A')!)
    await flush(React, 40)
    const chk = div.querySelector('input[aria-label="Filtrer A : Tom"]') as HTMLInputElement
    expect(chk).toBeTruthy()
    await click(React, chk)
    await flush(React, 60)
    expect(btn(div, 'Cellule A3')).toBeFalsy()
    expect(colAOrder(div)).toEqual(['Cellule A1', 'Cellule A2', 'Cellule A4', ...TAIL])
    await click(React, btn(div, 'Tout cocher la colonne A')!)
    await flush(React, 60)
    expect(colAOrder(div)).toEqual(['Cellule A1', 'Cellule A2', 'Cellule A3', 'Cellule A4', ...TAIL])

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)

  it('menu ligne/colonne : insérer une ligne avant 2 (formule ajustée), supprimer la colonne A (formules ajustées)', async () => {
    const { React, root, div, store } = await renderApp()

    await click(React, btn(div, 'Menu ligne 2')!)
    await flush(React, 40)
    await click(React, btn(div, 'Insérer une ligne avant 2')!)
    await flush(React, 80)
    await click(React, btn(div, 'Cellule B5')!)
    await flush(React, 40)
    expect((div.querySelector('input[aria-label="Barre de formule"]') as HTMLInputElement).value).toBe('=MOYENNE(B3:B4)')
    expect(btn(div, 'Cellule B5')?.textContent).toBe('13.5')

    await click(React, btn(div, 'Menu colonne A')!)
    await flush(React, 40)
    await click(React, btn(div, 'Supprimer la colonne A')!)
    await flush(React, 80)
    expect(btn(div, 'Cellule A1')?.textContent).toBe('Note')
    await click(React, btn(div, 'Cellule A5')!)
    await flush(React, 40)
    expect((div.querySelector('input[aria-label="Barre de formule"]') as HTMLInputElement).value).toBe('=MOYENNE(A3:A4)')
    expect(btn(div, 'Cellule A5')?.textContent).toBe('13.5')
    await flush(React, 550)
    const st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.A5?.f).toBe('MOYENNE(A3:A4)')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)

  it('masquer/afficher une colonne, largeur manuelle et ajustée au contenu', async () => {
    const { React, root, div } = await renderApp()

    await click(React, btn(div, 'Menu colonne B')!)
    await flush(React, 40)
    await click(React, btn(div, 'Masquer la colonne B')!)
    await flush(React, 60)
    expect(btn(div, 'Colonne B')).toBeFalsy()
    expect(btn(div, 'Cellule B2')).toBeFalsy()
    expect(btn(div, 'Cellule A2')?.textContent).toBe('Ana')

    await click(React, btn(div, 'Menu colonne A')!)
    await flush(React, 40)
    await click(React, btn(div, 'Afficher toutes les colonnes')!)
    await flush(React, 60)
    expect(btn(div, 'Colonne B')).toBeTruthy()
    expect(btn(div, 'Cellule B2')?.textContent).toBe('15')

    await click(React, btn(div, 'Menu colonne A')!)
    await flush(React, 40)
    const w = div.querySelector('input[aria-label="Largeur colonne A"]') as HTMLInputElement
    expect(w).toBeTruthy()
    await React.act(async () => {
      setInput(w, '120')
    })
    await flush(React, 60)
    expect(div.querySelector('.tl-grid thead th.tl-colth')?.getAttribute('style')).toContain('width: 120px')

    await click(React, btn(div, 'Menu colonne A')!)
    await flush(React, 40)
    await click(React, btn(div, 'Ajuster la largeur de A au contenu')!)
    await flush(React, 60)
    expect(div.querySelector('.tl-grid thead th.tl-colth')?.getAttribute('style')).toContain('width: 74px')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)

  it('feuilles : renommer (double-clic), dupliquer (clic droit, copie active), supprimer (2 clics), nouvelle feuille', async () => {
    const { React, root, div } = await renderApp()
    expect(tabBtn(div, 'Feuille Feuil 1')).toBeTruthy()

    await dblclick(React, tabBtn(div, 'Feuille Feuil 1')!)
    await flush(React, 40)
    const ren = div.querySelector('input[aria-label="Renommer la feuille"]') as HTMLInputElement
    expect(ren).toBeTruthy()
    await React.act(async () => {
      setInput(ren, 'Notes')
    })
    await key(React, ren, { key: 'Enter' })
    await flush(React, 60)
    expect(tabBtn(div, 'Feuille Notes')).toBeTruthy()
    expect(tabBtn(div, 'Feuille Feuil 1')).toBeFalsy()

    await ctxmenu(React, tabBtn(div, 'Feuille Notes')!)
    await flush(React, 40)
    await click(React, btn(div, 'Dupliquer la feuille Notes')!)
    await flush(React, 80)
    const copy = tabBtn(div, 'Feuille Notes — copie')
    expect(copy).toBeTruthy()
    expect(copy?.getAttribute('aria-selected')).toBe('true')
    expect(btn(div, 'Cellule A2')?.textContent).toBe('Ana')

    await ctxmenu(React, copy!)
    await flush(React, 40)
    await click(React, btn(div, 'Supprimer la feuille Notes — copie')!)
    await flush(React, 40)
    await click(React, btn(div, 'Confirmer la suppression de Notes — copie')!)
    await flush(React, 80)
    expect(tabBtn(div, 'Feuille Notes — copie')).toBeFalsy()
    expect(tabBtn(div, 'Feuille Notes')?.getAttribute('aria-selected')).toBe('true')

    await click(React, btn(div, 'Nouvelle feuille')!)
    await flush(React, 80)
    expect(tabBtn(div, 'Feuille Feuil 2')?.getAttribute('aria-selected')).toBe('true')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)

  it('zoom (+/−/100 %, persisté) et volets figés à la cellule active (persistés)', async () => {
    const { React, root, div, store } = await renderApp()

    await click(React, btn(div, 'Zoom avant')!)
    await flush(React, 40)
    expect(div.querySelector('.tl-zoom')?.textContent).toContain('110 %')
    expect(localStorage.getItem('skouar:taol:zoom')).toBe('1.1')
    await click(React, btn(div, 'Zoom avant')!)
    await flush(React, 40)
    expect(div.querySelector('.tl-zoom')?.textContent).toContain('120 %')
    await click(React, btn(div, 'Zoom arrière')!)
    await flush(React, 40)
    expect(div.querySelector('.tl-zoom')?.textContent).toContain('110 %')
    await click(React, btn(div, 'Zoom 100 %')!)
    await flush(React, 40)
    expect(div.querySelector('.tl-zoom')?.textContent).toContain('100 %')
    expect(localStorage.getItem('skouar:taol:zoom')).toBe('1')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    const second = await renderApp()
    expect(second.div.querySelector('.tl-zoom')?.textContent).toContain('100 %')
    await click(second.React, btn(second.div, 'Zoom avant')!)
    await flush(second.React, 40)
    expect(localStorage.getItem('skouar:taol:zoom')).toBe('1.1')
    await second.React.act(async () => {
      second.root.unmount()
    })
    second.div.remove()

    const { React: R3, root: r3, div: d3, store: st3 } = await renderApp()
    await click(R3, btn(d3, 'Cellule B2')!)
    await flush(R3, 40)
    await click(R3, btn(d3, 'Onglet Affichage')!)
    await flush(R3, 40)
    await click(R3, btn(d3, 'Figer les volets à la cellule active')!)
    await flush(R3, 60)
    expect(btn(d3, 'Libérer les volets')).toBeTruthy()
    expect(btn(d3, 'Cellule B2')?.closest('td')?.classList.contains('tl-frozen')).toBe(true)
    await flush(R3, 550)
    const s = await st3.loadState()
    expect(s.wbs[0].sheets[0].view?.freeze).toEqual({ c: 1, r: 1 })
    await click(R3, btn(d3, 'Onglet Affichage')!)
    await flush(R3, 40)
    await click(R3, btn(d3, 'Libérer les volets')!)
    await flush(R3, 60)
    expect(btn(d3, 'Figer les volets à la cellule active')).toBeTruthy()
    await flush(R3, 550)
    const s2 = await st3.loadState()
    expect(s2.wbs[0].sheets[0].view?.freeze ?? null).toBeNull()
    void store

    await R3.act(async () => {
      r3.unmount()
    })
    d3.remove()
  }, 25000)
})
