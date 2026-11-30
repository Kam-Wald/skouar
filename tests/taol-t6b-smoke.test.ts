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

async function renderApp(fresh = true) {
  const store = await import('../src/apps/taol/store')
  if (fresh) await store.db.table('kv').clear()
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

const key = async (React: typeof import('react'), target: HTMLElement | Window, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const openTab = async (React: typeof import('react'), div: HTMLElement, label: string): Promise<void> => {
  await click(React, btn(div, `Onglet ${label}`)!)
  await flush(React, 40)
}

const tabBtn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('.tl-tabs button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const setSelect = (el: HTMLSelectElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

const typeInCell = async (React: typeof import('react'), div: HTMLElement, firstChar: string, fullText: string): Promise<void> => {
  const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
  await key(React, wrap, { key: firstChar })
  await flush(React, 40)
  const ed = div.querySelector('.tl-celledit') as HTMLInputElement
  expect(ed).toBeTruthy()
  await React.act(async () => {
    setInput(ed, fullText)
  })
  await key(React, ed, { key: 'Enter' })
  await flush(React, 60)
}

describe('Taol — recherche/remplacement feuille + classeur, graphiques SVG (smoke jsdom, CDC §7.G/§10)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('Ctrl+F recherche : compteur, Entrée saute à la cellule, portée classeur saute de feuille ; Ctrl+H remplace occurrence et portée (CDC §7.G)', async () => {
    const { React, root, div, store } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement

    await click(React, btn(div, 'Nouvelle feuille')!)
    await flush(React, 60)
    await click(React, btn(div, 'Cellule A1')!)
    await typeInCell(React, div, 'p', 'pomme')
    expect(btn(div, 'Cellule A1')?.textContent).toBe('pomme')

    await click(React, tabBtn(div, 'Feuille Feuil 1')!)
    await flush(React, 60)

    await key(React, wrap, { key: 'f', ctrlKey: true })
    await flush(React, 40)
    const q = div.querySelector('input[aria-label="Rechercher"]') as HTMLInputElement
    expect(q).toBeTruthy()
    await React.act(async () => {
      setInput(q, 'tom')
    })
    await flush(React, 60)
    expect(div.querySelector('[data-pop="taolsearch"] .tl-muted')?.textContent).toBe('1/1')
    await key(React, q, { key: 'Enter' })
    await flush(React, 60)
    expect(div.querySelector('.tl-status')?.textContent).toContain('Cellule A3')

    await React.act(async () => {
      setInput(q, 'pomme')
    })
    await flush(React, 60)
    expect(div.querySelector('[data-pop="taolsearch"] .tl-muted')?.textContent).toBe('0')
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Portée de la recherche"]') as HTMLSelectElement, 'classeur')
    })
    await flush(React, 60)
    expect(div.querySelector('[data-pop="taolsearch"] .tl-muted')?.textContent).toBe('1/1')
    await key(React, q, { key: 'Enter' })
    await flush(React, 60)
    expect(tabBtn(div, 'Feuille Feuil 2')?.getAttribute('aria-selected')).toBe('true')
    expect(div.querySelector('.tl-status')?.textContent).toContain('Cellule A1')

    await key(React, wrap, { key: 'h', ctrlKey: true })
    await flush(React, 40)
    const q2 = div.querySelector('input[aria-label="Rechercher"]') as HTMLInputElement
    const rep = div.querySelector('input[aria-label="Remplacer par"]') as HTMLInputElement
    expect(rep).toBeTruthy()
    await React.act(async () => {
      setInput(q2, 'pomme')
      setInput(rep, 'poire')
    })
    await flush(React, 60)
    await click(React, btn(div, 'Tout remplacer dans la portée')!)
    await flush(React, 80)
    expect(btn(div, 'Cellule A1')?.textContent).toBe('poire')
    await flush(React, 550)
    let st = await store.loadState()
    const f2 = st.wbs[0].sheets.find((x) => x.name === 'Feuil 2')
    expect(f2?.cells.A1?.v).toBe('poire')

    await click(React, tabBtn(div, 'Feuille Feuil 1')!)
    await flush(React, 60)
    await key(React, wrap, { key: 'h', ctrlKey: true })
    await flush(React, 40)
    const q3 = div.querySelector('input[aria-label="Rechercher"]') as HTMLInputElement
    const rep3 = div.querySelector('input[aria-label="Remplacer par"]') as HTMLInputElement
    await React.act(async () => {
      setInput(q3, 'Ana')
      setInput(rep3, 'Zoé')
    })
    await flush(React, 60)
    expect(div.querySelector('[data-pop="taolsearch"] .tl-muted')?.textContent).toBe('1/1')
    await click(React, btn(div, "Remplacer l'occurrence courante")!)
    await flush(React, 80)
    expect(btn(div, 'Cellule A2')?.textContent).toBe('Zoé')

    await click(React, btn(div, 'Fermer la recherche')!)
    await flush(React, 40)
    expect(div.querySelector('[data-pop="taolsearch"]')).toBeFalsy()

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('graphique SVG sur une plage : aperçu live, ajout, changement de type, suppression, persistance (CDC §10)', async () => {
    const { React, root, div, store } = await renderApp()

    await click(React, btn(div, 'Cellule A1')!)
    await click(React, btn(div, 'Cellule B4')!, { shiftKey: true })
    await flush(React, 40)
    await openTab(React, div, 'Insertion')
    await click(React, btn(div, 'Graphique sur la sélection')!)
    await flush(React, 60)
    const modal = div.querySelector('[data-pop="taolchart"]') as HTMLElement
    expect(modal).toBeTruthy()
    expect(modal.querySelector('svg polyline')).toBeTruthy()
    await React.act(async () => {
      setSelect(modal.querySelector('select[aria-label="Type de graphique"]') as HTMLSelectElement, 'bar')
    })
    await flush(React, 40)
    expect(modal.querySelector('svg rect')).toBeTruthy()
    await React.act(async () => {
      setInput(modal.querySelector('input[aria-label="Titre du graphique"]') as HTMLInputElement, 'Notes')
    })
    await click(React, btn(div, 'Ajouter le graphique')!)
    await flush(React, 80)
    const chart = div.querySelector('.tl-chart') as HTMLElement
    expect(chart).toBeTruthy()
    expect(chart.querySelector('.tl-chart-head-title')?.textContent).toBe('Notes')
    expect(chart.querySelector('svg rect')).toBeTruthy()
    await flush(React, 550)
    let st = await store.loadState()
    expect(st.wbs[0].sheets[0].charts?.length).toBe(1)
    expect(st.wbs[0].sheets[0].charts?.[0].box).toEqual({ c1: 0, r1: 0, c2: 1, r2: 3 })
    expect(st.wbs[0].sheets[0].charts?.[0].type).toBe('bar')

    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Type du graphique Notes"]') as HTMLSelectElement, 'pie')
    })
    await flush(React, 60)
    expect(div.querySelector('.tl-chart svg path')).toBeTruthy()
    await flush(React, 550)
    st = await store.loadState()
    expect(st.wbs[0].sheets[0].charts?.[0].type).toBe('pie')

    await click(React, btn(div, 'Supprimer le graphique Notes')!)
    await flush(React, 80)
    expect(div.querySelector('.tl-chart')).toBeFalsy()
    await flush(React, 550)
    st = await store.loadState()
    expect(st.wbs[0].sheets[0].charts ?? []).toEqual([])

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)
})
