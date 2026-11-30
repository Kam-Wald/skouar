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

describe('Taol — grille & édition (smoke jsdom, CDC §7.A/§7.E/§7.F/§7.G/§7.H)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
  })

  it('édition cellule (formule recalculée + persistée), barre de formule, copier/coller (ajustement formules), coller spécial valeurs, Ctrl+D, undo/redo, Ctrl+G, Ctrl+;, barre d’état, sélections (plage, colonne, Ctrl+clic), collage TSV', async () => {
    const { React, root, div, store } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement

    await click(React, btn(div, 'Cellule A5')!)
    await flush(React, 40)
    expect(div.querySelector('.tl-status')?.textContent).toContain('Cellule A5')
    await typeInCell(React, div, '=', '=SOMME(B2:B3)')
    expect(btn(div, 'Cellule A5')?.textContent).toBe('27')
    expect((div.querySelector('input[aria-label="Barre de formule"]') as HTMLInputElement).value).toBe('=SOMME(B2:B3)')
    await flush(React, 550)
    let st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.A5?.v).toBe(27)

    await click(React, btn(div, 'Cellule B4')!)
    await click(React, btn(div, 'Copier la sélection')!)
    await flush(React, 40)
    await click(React, btn(div, 'Cellule B5')!)
    await click(React, btn(div, 'Coller la sélection')!)
    await flush(React, 60)
    expect(btn(div, 'Cellule B5')?.textContent).toBe('12.75')
    expect((div.querySelector('input[aria-label="Barre de formule"]') as HTMLInputElement).value).toBe('=MOYENNE(B3:B4)')

    await click(React, btn(div, 'Coller spécial')!)
    await flush(React, 40)
    await click(React, btn(div, 'Coller les valeurs uniquement')!)
    await flush(React, 60)
    expect(btn(div, 'Cellule B5')?.textContent).toBe('13.5')
    expect((div.querySelector('input[aria-label="Barre de formule"]') as HTMLInputElement).value).toBe('13.5')

    await click(React, btn(div, 'Cellule D1')!)
    await typeInCell(React, div, '1', '1')
    await click(React, btn(div, 'Cellule D2')!)
    await typeInCell(React, div, '2', '2')
    expect(btn(div, 'Cellule D2')?.textContent).toBe('2')
    await click(React, btn(div, 'Cellule D1')!)
    await click(React, btn(div, 'Cellule D2')!, { shiftKey: true })
    await flush(React, 40)
    expect(btn(div, 'Cellule D2')?.classList.contains('sel')).toBe(true)
    await key(React, wrap, { key: 'd', ctrlKey: true })
    await flush(React, 60)
    expect(btn(div, 'Cellule D2')?.textContent).toBe('1')
    await key(React, wrap, { key: 'z', ctrlKey: true })
    await flush(React, 60)
    expect(btn(div, 'Cellule D2')?.textContent).toBe('2')
    await key(React, wrap, { key: 'z', ctrlKey: true, shiftKey: true })
    await flush(React, 60)
    expect(btn(div, 'Cellule D2')?.textContent).toBe('1')

    await key(React, wrap, { key: 'g', ctrlKey: true })
    await flush(React, 40)
    const goto = div.querySelector('input[aria-label="Atteindre une cellule"]') as HTMLInputElement
    expect(goto).toBeTruthy()
    await React.act(async () => {
      setInput(goto, 'C3')
    })
    await click(React, btn(div, 'Aller à la cellule')!)
    await flush(React, 40)
    expect(div.querySelector('.tl-status')?.textContent).toContain('Cellule C3')

    await click(React, btn(div, 'Cellule A9')!)
    await key(React, wrap, { key: ';', ctrlKey: true })
    await flush(React, 60)
    expect(btn(div, 'Cellule A9')?.textContent).toMatch(/^\d{2}\/\d{2}\/\d{4}$/)

    await click(React, btn(div, 'Cellule B2')!)
    await click(React, btn(div, 'Cellule B3')!, { shiftKey: true })
    await flush(React, 40)
    expect(div.querySelector('.tl-status')?.textContent).toContain('Somme : 27')
    await click(React, btn(div, 'Changer l’indicateur de sélection')!)
    await flush(React, 40)
    expect(div.querySelector('.tl-status')?.textContent).toContain('Moyenne : 13.5')
    await click(React, btn(div, 'Changer l’indicateur de sélection')!)
    await flush(React, 40)
    expect(div.querySelector('.tl-status')?.textContent).toContain('Nb : 2')

    await click(React, btn(div, 'Colonne B')!)
    await flush(React, 40)
    expect(btn(div, 'Colonne B')?.classList.contains('sel')).toBe(true)
    await click(React, btn(div, 'Ligne 2')!)
    await flush(React, 40)
    expect(btn(div, 'Ligne 2')?.classList.contains('sel')).toBe(true)

    await click(React, btn(div, 'Cellule B2')!)
    await click(React, btn(div, 'Cellule B4')!, { ctrlKey: true })
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.classList.contains('sel')).toBe(true)
    expect(btn(div, 'Cellule B4')?.classList.contains('sel')).toBe(true)

    await click(React, btn(div, 'Cellule C1')!)
    await click(React, btn(div, 'Coller du texte (TSV/CSV)')!)
    await flush(React, 40)
    const ta = div.querySelector('textarea[aria-label="Texte à coller (TSV/CSV)"]') as HTMLTextAreaElement
    expect(ta).toBeTruthy()
    await React.act(async () => {
      setInput(ta, 'x\ty\n1,5\t2')
    })
    await click(React, btn(div, 'Coller le texte dans la grille')!)
    await flush(React, 60)
    expect(btn(div, 'Cellule C1')?.textContent).toBe('x')
    expect(btn(div, 'Cellule D1')?.textContent).toBe('y')
    expect(btn(div, 'Cellule C2')?.textContent).toBe('1.5')
    expect(btn(div, 'Cellule D2')?.textContent).toBe('2')

    await click(React, btn(div, 'Nouvelle feuille')!)
    await flush(React, 60)
    expect(tabBtn(div, 'Feuille Feuil 2')).toBeTruthy()

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)
})
