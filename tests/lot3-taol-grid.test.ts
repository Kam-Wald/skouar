// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function renderApp() {
  const store = await import('../src/apps/taol/store')
  await store.flushAllSaves()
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
  await flush(React, 200)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  return { React, root, div, store, btn }
}

const key = async (React: typeof import('react'), target: HTMLElement | Window, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const setInput = (el: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('lot 3 — Taol : grille = un seul arrêt Tab, flèches, annonces SR, édition clavier', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.flushAllSaves()
    await store.db.table('kv').clear()
  })

  it('structure ARIA : wrap tabbable unique, cellules en tabIndex=-1, aria-activedescendant + annonce de la cellule active', async () => {
    const { React, root, div } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
    expect(wrap.getAttribute('role')).toBe('grid')
    expect(wrap.tabIndex).toBe(0)
    expect(wrap.getAttribute('aria-activedescendant')).toBe('tl-cell-A1')
    const cells = Array.from(div.querySelectorAll('.tl-cell')) as HTMLElement[]
    expect(cells.length).toBeGreaterThan(20)
    expect(cells.every((c) => c.tabIndex === -1)).toBe(true)
    const sr = div.querySelector('.tl-sr') as HTMLElement
    expect(sr.getAttribute('role')).toBe('status')
    expect(sr.textContent).toContain('Cellule A1')
    expect(div.querySelector('td[role="gridcell"]')).toBeTruthy()
    expect(div.querySelector('th[role="columnheader"]')).toBeTruthy()
    expect(div.querySelector('th[role="rowheader"]')).toBeTruthy()
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('clavier : Tab dans la grille, flèches déplacent la cellule active (annoncée), Entrée édite, Entrée valide, focus revient à la grille', async () => {
    const { React, root, div, btn } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
    await React.act(async () => {
      wrap.focus()
    })
    expect(document.activeElement).toBe(wrap)
    await key(React, wrap, { key: 'ArrowDown' })
    await flush(React, 60)
    expect(wrap.getAttribute('aria-activedescendant')).toBe('tl-cell-A2')
    const sr = div.querySelector('.tl-sr') as HTMLElement
    expect(sr.textContent).toContain('Cellule A2')
    expect(sr.textContent).toContain('Ana')
    await key(React, wrap, { key: 'ArrowRight' })
    await flush(React, 60)
    expect(wrap.getAttribute('aria-activedescendant')).toBe('tl-cell-B2')
    expect(sr.textContent).toContain('15')
    await key(React, wrap, { key: 'Enter' })
    await flush(React, 60)
    const ed = div.querySelector('.tl-celledit') as HTMLInputElement
    expect(ed).toBeTruthy()
    await React.act(async () => {
      setInput(ed, '42')
    })
    await key(React, ed, { key: 'Enter' })
    await flush(React, 120)
    expect(div.querySelector('.tl-celledit')).toBeNull()
    expect(document.activeElement).toBe(wrap)
    expect(btn('Cellule B2')?.textContent).toContain('42')
    expect((div.querySelector('.tl-sr') as HTMLElement).textContent).toContain('42')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('plage au clavier : Maj+flèches étend la sélection ; en-têtes hors tabulation (menus via Maj+F10 / Ctrl+F10, cf. fix-taol-tab)', async () => {
    const { React, root, div, btn } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
    await React.act(async () => {
      wrap.focus()
    })
    await key(React, wrap, { key: 'ArrowRight' })
    await flush(React, 40)
    await key(React, wrap, { key: 'ArrowDown', shiftKey: true })
    await flush(React, 60)
    await key(React, wrap, { key: 'ArrowDown', shiftKey: true })
    await flush(React, 60)
    const selCells = Array.from(div.querySelectorAll('.tl-cell.sel')) as HTMLElement[]
    expect(selCells.length).toBeGreaterThanOrEqual(2)
    expect(wrap.getAttribute('aria-activedescendant')).toBe('tl-cell-B3')
    const colMenu = btn('Menu colonne B')
    const rowMenu = btn('Menu ligne 3')
    expect(colMenu).toBeTruthy()
    expect(rowMenu).toBeTruthy()
    expect(colMenu!.tabIndex).toBe(-1)
    expect(rowMenu!.tabIndex).toBe(-1)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
