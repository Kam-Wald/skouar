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

const openTab = async (React: typeof import('react'), div: HTMLElement, label: string): Promise<void> => {
  await click(React, btn(div, `Onglet ${label}`)!)
  await flush(React, 40)
}

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const setSelect = (el: HTMLSelectElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('Taol — mise en forme avancée : bordures, fusion, sparkline, conditionnelle, styles rapides, police de grille (smoke jsdom, CDC §9.C/§9.D/§9.E/§9.F)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('bordures (toutes/contour/aucune) + fusion/défusion + sparkline sur la sélection', async () => {
    const { React, root, div, store } = await renderApp()
    await openTab(React, div, 'Style')

    await click(React, btn(div, 'Cellule B2')!)
    await click(React, btn(div, 'Cellule C3')!, { shiftKey: true })
    await flush(React, 40)

    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Style de bordure"]') as HTMLSelectElement, '2|solid')
    })
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Appliquer des bordures"]') as HTMLSelectElement, 'all')
    })
    await flush(React, 60)
    expect(btn(div, 'Cellule B2')?.closest('td')?.style.borderTop).toBe('2px solid rgb(100, 116, 139)')
    expect(btn(div, 'Cellule C3')?.closest('td')?.style.borderBottom).toBe('2px solid rgb(100, 116, 139)')

    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Appliquer des bordures"]') as HTMLSelectElement, 'none')
    })
    await flush(React, 60)
    expect(btn(div, 'Cellule B2')?.closest('td')?.style.borderTop).toBe('')

    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Appliquer des bordures"]') as HTMLSelectElement, 'outer')
    })
    await flush(React, 60)
    expect(btn(div, 'Cellule B2')?.closest('td')?.style.borderTop).toBe('2px solid rgb(100, 116, 139)')
    expect(btn(div, 'Cellule C3')?.closest('td')?.style.borderRight).toBe('2px solid rgb(100, 116, 139)')

    await click(React, btn(div, 'Fusionner la sélection')!)
    await flush(React, 60)
    expect(btn(div, 'Cellule B2')?.closest('td')?.getAttribute('colspan')).toBe('2')
    expect(btn(div, 'Cellule B2')?.closest('td')?.getAttribute('rowspan')).toBe('2')
    expect(btn(div, 'Cellule C3')).toBeFalsy()
    expect(btn(div, 'Cellule B2')?.textContent).toBe('15')
    await flush(React, 550)
    let st = await store.loadState()
    expect(st.wbs[0].sheets[0].merged?.B2).toEqual({ c1: 1, r1: 1, c2: 2, r2: 2 })

    await click(React, btn(div, 'Défusionner la cellule active')!)
    await flush(React, 60)
    expect(btn(div, 'Cellule C3')).toBeTruthy()
    await flush(React, 550)
    st = await store.loadState()
    expect(st.wbs[0].sheets[0].merged ?? {}).toEqual({})

    await click(React, btn(div, 'Cellule B2')!)
    await click(React, btn(div, 'Sparkline (barre proportionnelle dans la cellule)')!)
    await flush(React, 60)
    const spark = btn(div, 'Cellule B2')?.querySelector('.tl-spark > span') as HTMLElement
    expect(spark).toBeTruthy()
    expect(spark.style.width).toBe('100%')
    await click(React, btn(div, 'Cellule B4')!)
    await click(React, btn(div, 'Sparkline (barre proportionnelle dans la cellule)')!)
    await flush(React, 60)
    const spark4 = btn(div, 'Cellule B4')?.querySelector('.tl-spark > span') as HTMLElement
    expect(spark4).toBeTruthy()
    expect(spark4.style.width).toBe('100%')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('mise en forme conditionnelle : règle colonne (fond) puis plage (barre de données), liste et suppression', async () => {
    const { React, root, div, store } = await renderApp()

    await click(React, btn(div, 'Menu colonne B')!)
    await flush(React, 40)
    await click(React, btn(div, 'Conditionnelle colonne B')!)
    await flush(React, 40)
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Opérateur de condition"]') as HTMLSelectElement, '>')
      setInput(div.querySelector('input[aria-label="Valeur de la condition"]') as HTMLInputElement, '13')
    })
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Type de règle"]') as HTMLSelectElement, 'bg')
    })
    await click(React, div.querySelector('[data-pop="taolcf"] button[aria-label="#dc2626"]') as HTMLButtonElement)
    await click(React, btn(div, 'Ajouter la règle')!)
    await flush(React, 80)
    expect(btn(div, 'Cellule B2')?.style.backgroundColor).toBe('rgb(220, 38, 38)')
    expect(btn(div, 'Cellule B3')?.style.backgroundColor).toBe('')
    expect(btn(div, 'Cellule B4')?.style.backgroundColor).toBe('rgb(220, 38, 38)')
    await flush(React, 550)
    let st = await store.loadState()
    expect(st.wbs[0].sheets[0].cf).toEqual([{ col: 1, op: '>', value: 13, bg: '#dc2626', kind: 'bg' }])

    await click(React, btn(div, 'Cellule B2')!)
    await click(React, btn(div, 'Cellule B3')!, { shiftKey: true })
    await flush(React, 40)
    await openTab(React, div, 'Style')
    await click(React, btn(div, 'Mise en forme conditionnelle')!)
    await flush(React, 40)
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Type de règle"]') as HTMLSelectElement, 'databar')
      setInput(div.querySelector('input[aria-label="Valeur de la condition"]') as HTMLInputElement, '0')
    })
    await click(React, div.querySelector('[data-pop="taolcf"] button[aria-label="#2563eb"]') as HTMLButtonElement)
    await click(React, btn(div, 'Ajouter la règle')!)
    await flush(React, 80)
    expect(btn(div, 'Cellule B2')?.style.backgroundColor).toBe('rgb(220, 38, 38)')
    expect(btn(div, 'Cellule B3')?.style.background).toContain('linear-gradient')
    expect(btn(div, 'Cellule B3')?.style.background).toContain('80%')
    await flush(React, 550)
    st = await store.loadState()
    expect(st.wbs[0].sheets[0].cf?.length).toBe(2)

    await openTab(React, div, 'Style')
    await click(React, btn(div, 'Mise en forme conditionnelle')!)
    await flush(React, 40)
    expect(btn(div, 'Supprimer la règle 1')).toBeTruthy()
    await click(React, btn(div, 'Supprimer la règle 1')!)
    await flush(React, 80)
    expect(btn(div, 'Cellule B3')?.style.background).toBe('')
    expect(btn(div, 'Cellule B2')?.style.backgroundColor).toBe('rgb(220, 38, 38)')
    await flush(React, 550)
    st = await store.loadState()
    expect(st.wbs[0].sheets[0].cf?.length).toBe(1)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('styles rapides à un clic + effacer la mise en forme + police de grille persistée', async () => {
    const { React, root, div, store } = await renderApp()

    await click(React, btn(div, 'Cellule B1')!)
    await openTab(React, div, 'Style')
    await click(React, btn(div, 'Styles rapides')!)
    await flush(React, 40)
    await click(React, btn(div, 'Style rapide : En-tête de tableau')!)
    await flush(React, 60)
    const b1 = btn(div, 'Cellule B1')
    expect(b1?.style.fontWeight).toBe('bold')
    expect(b1?.style.backgroundColor).toBe('rgb(237, 233, 254)')
    expect(b1?.closest('td')?.style.borderTop).toContain('2px')
    await flush(React, 550)
    let st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.B1?.s?.bold).toBe(true)

    await openTab(React, div, 'Style')
    await click(React, btn(div, 'Styles rapides')!)
    await flush(React, 40)
    await click(React, btn(div, 'Effacer la mise en forme')!)
    await flush(React, 60)
    expect(btn(div, 'Cellule B1')?.style.fontWeight).toBe('')
    expect(btn(div, 'Cellule B1')?.style.backgroundColor).toBe('')
    await flush(React, 550)
    st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.B1?.s ?? null).toBeNull()

    await openTab(React, div, 'Affichage')
    await click(React, btn(div, 'Affichage de la grille')!)
    await flush(React, 40)
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Police de la grille"]') as HTMLSelectElement, "'JetBrains Mono', monospace")
      setInput(div.querySelector('input[aria-label="Taille de police de la grille"]') as HTMLInputElement, '16')
    })
    await flush(React, 60)
    expect(localStorage.getItem('skouar:taol:gridFont')).toBe("'JetBrains Mono', monospace")
    expect(localStorage.getItem('skouar:taol:gridFontSize')).toBe('16')
    const wrap = div.querySelector('.tl-grid-wrap')?.parentElement as HTMLElement
    expect(wrap.style.fontFamily).toContain('JetBrains Mono')
    expect(wrap.style.fontSize).toBe('16px')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    const again = await renderApp(false)
    const wrap2 = again.div.querySelector('.tl-grid-wrap')?.parentElement as HTMLElement
    expect(wrap2.style.fontFamily).toContain('JetBrains Mono')
    expect(wrap2.style.fontSize).toBe('16px')
    await again.React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
    void store
  }, 25000)
})
