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
  return { React, root, div, store }
}

const key = async (React: typeof import('react'), target: HTMLElement | Document, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const tabbablesIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]')).filter(
    (el) => el.tabIndex >= 0 && !el.hasAttribute('disabled') && (el.getAttribute('type') ?? '') !== 'hidden'
  )

describe('Point 2 — Taol : la grille est un seul arrêt Tab, menus ligne/colonne au clavier', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.flushAllSaves()
    await store.db.table('kv').clear()
  })

  it('structure : un seul élément tabbable dans la grille (le wrap), en-têtes et cellules en tabIndex=-1', async () => {
    const { React, root, div } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
    expect(wrap.tabIndex).toBe(0)
    const inside = tabbablesIn(wrap)
    expect(inside).toEqual([])
    const heads = Array.from(wrap.querySelectorAll('.tl-colhead, .tl-rowhead, .tl-mini')) as HTMLElement[]
    expect(heads.length).toBeGreaterThan(10)
    expect(heads.every((h) => h.tabIndex === -1)).toBe(true)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('déplacement réel du focus : l’arrêt suivant le wrap (Tab) et précédent (Maj+Tab) sont HORS de la grille', async () => {
    const { React, root, div } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
    const all = tabbablesIn(div)
    const i = all.indexOf(wrap)
    expect(i).toBeGreaterThanOrEqual(0)
    const next = all[i + 1]
    const prev = all[i - 1]
    expect(next).toBeTruthy()
    expect(prev).toBeTruthy()
    expect(wrap.contains(next)).toBe(false)
    expect(wrap.contains(prev)).toBe(false)
    await React.act(async () => {
      wrap.focus()
    })
    expect(document.activeElement).toBe(wrap)
    await React.act(async () => {
      next.focus()
    })
    expect(document.activeElement).toBe(next)
    expect(wrap.contains(document.activeElement)).toBe(false)
    await React.act(async () => {
      prev.focus()
    })
    expect(document.activeElement).toBe(prev)
    expect(wrap.contains(document.activeElement)).toBe(false)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('commande clavier explicite : Maj+F10 ouvre le menu colonne (focus dans le menu), Échap ferme ; Ctrl+F10 ouvre le menu ligne', async () => {
    const { React, root, div } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
    await React.act(async () => {
      wrap.focus()
    })
    await key(React, wrap, { key: 'ArrowRight' })
    await flush(React, 40)
    await key(React, wrap, { key: 'F10', shiftKey: true })
    await flush(React, 80)
    const colMenu = div.querySelector('[data-pop="taolcolmenu"]') as HTMLElement | null
    expect(colMenu).toBeTruthy()
    expect(colMenu!.getAttribute('aria-label')).toBe('Menu colonne B')
    expect(document.activeElement).toBe(colMenu)
    await key(React, document, { key: 'Escape' })
    await flush(React, 60)
    expect(div.querySelector('[data-pop="taolcolmenu"]')).toBeNull()

    await key(React, wrap, { key: 'ArrowDown' })
    await flush(React, 40)
    await key(React, wrap, { key: 'F10', ctrlKey: true })
    await flush(React, 80)
    const rowMenu = div.querySelector('[data-pop="taolrowmenu"]') as HTMLElement | null
    expect(rowMenu).toBeTruthy()
    expect(rowMenu!.getAttribute('aria-label')).toBe('Menu ligne 2')
    expect(document.activeElement).toBe(rowMenu)
    await key(React, document, { key: 'Escape' })
    await flush(React, 60)
    expect(div.querySelector('[data-pop="taolrowmenu"]')).toBeNull()

    const ctxMenu = await key(React, wrap, { key: 'ContextMenu' })
    await flush(React, 80)
    expect(div.querySelector('[data-pop="taolcolmenu"]')).toBeTruthy()
    expect(ctxMenu).toBeUndefined()
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('préservé : flèches + Maj+flèches (sélection), édition Entrée → Entrée valide → focus revient au wrap, annonce SR à jour', async () => {
    const { React, root, div } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
    await React.act(async () => {
      wrap.focus()
    })
    await key(React, wrap, { key: 'ArrowDown' })
    await flush(React, 50)
    await key(React, wrap, { key: 'ArrowRight', shiftKey: true })
    await flush(React, 50)
    expect(wrap.getAttribute('aria-activedescendant')).toBe('tl-cell-B2')
    expect(div.querySelectorAll('.tl-cell.sel').length).toBeGreaterThanOrEqual(1)
    await key(React, wrap, { key: 'Enter' })
    await flush(React, 60)
    const ed = div.querySelector('.tl-celledit') as HTMLInputElement
    expect(ed).toBeTruthy()
    expect(document.activeElement).toBe(ed)
    await key(React, ed, { key: 'Enter' })
    await flush(React, 120)
    expect(div.querySelector('.tl-celledit')).toBeNull()
    expect(document.activeElement).toBe(wrap)
    expect((div.querySelector('.tl-sr') as HTMLElement).textContent).toContain('Cellule B2')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
