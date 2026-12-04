// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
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

const flush = async (React: typeof import('react'), ms = 80) =>
  React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

const CODE = 'function f() {\n  return 1\n}\nfunction g() {\n  return 2\n}\n'

async function seed() {
  const store = await import('../src/apps/kod/store')
  const { makeNode } = await import('../src/apps/kod/tree')
  await store.db.table('projects').clear()
  await store.db.table('nodes').clear()
  await store.db.table('ui').clear()
  const p = await store.ensureDefaultProject()
  const n = makeNode(p.id, null, 'file', 'app.ts', CODE)
  await store.saveNode(n)
  const n2 = makeNode(p.id, null, 'file', 'notes.md', '# notes\nretour ici\n')
  await store.saveNode(n2)
  await store.saveUi({ ...store.DEFAULT_UI(), projectId: p.id, openTabs: [n.id], activeTab: n.id })
  return { store, p, n, n2 }
}

async function renderApp() {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const KodApp = (await import('../src/apps/kod/KodApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/kod'] }, React.createElement(KodApp)))
  })
  await flush(React, 100)
  return { React, root, div }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    ;(el as HTMLButtonElement).click()
  })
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

const input = (div: HTMLElement, label: string): HTMLInputElement => div.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement

describe('Kod — recherche + navigation + palette (smoke jsdom, CDC §8/§6.K)', () => {
  it('Ctrl+F compteur + Entrée sélectionne, Ctrl+H remplace tout, Ctrl+Shift+F projet + clic ouvre à la ligne, Ctrl+P flou, Ctrl+Shift+O symboles, Ctrl+G ligne, Ctrl+K commande tri, Échap ferme', async () => {
    const { store, n, n2 } = await seed()
    const { React, root, div } = await renderApp()
    const ta = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    expect(ta.value).toBe(CODE)

    await key(React, window, { key: 'f', ctrlKey: true })
    await flush(React, 40)
    setInput(input(div, 'Rechercher'), 'return')
    await flush(React, 40)
    expect(div.querySelector('.kd-count')?.textContent).toBe('1/2')
    await key(React, input(div, 'Rechercher'), { key: 'Enter' })
    await flush(React, 40)
    expect(ta.selectionStart).toBe(CODE.indexOf('return', 20))
    expect(div.querySelector('.kd-count')?.textContent).toBe('2/2')
    await key(React, input(div, 'Rechercher'), { key: 'Enter', shiftKey: true })
    await flush(React, 40)
    expect(ta.selectionStart).toBe(CODE.indexOf('return'))
    await click(React, btn(div, 'Afficher le remplacement')!)
    await flush(React, 40)
    setInput(input(div, 'Rechercher'), 'return')
    setInput(input(div, 'Remplacer par'), 'yield')
    await click(React, btn(div, 'Tout remplacer dans le fichier')!)
    await flush(React, 100)
    expect(ta.value).toBe(CODE.replace(/return/g, 'yield'))
    expect(div.querySelector('.toast')?.textContent).toContain('2 remplacement(s)')
    await key(React, document, { key: 'Escape' })
    await flush(React, 40)
    expect(div.querySelector('.kd-overlay')).toBeFalsy()

    await key(React, window, { key: 'f', ctrlKey: true, shiftKey: true })
    await flush(React, 40)
    setInput(input(div, 'Rechercher dans le projet'), 'retour')
    await flush(React, 60)
    expect(div.textContent).toContain('1 résultat(s)')
    const goBtn = btn(div, 'Aller à notes.md ligne 2')
    expect(goBtn).toBeTruthy()
    await click(React, goBtn!)
    await flush(React, 100)
    const ta2 = div.querySelector('textarea[aria-label="Éditeur — notes.md"]') as HTMLTextAreaElement
    expect(ta2).toBeTruthy()
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 2, Col 1')

    await key(React, window, { key: 'p', ctrlKey: true })
    await flush(React, 40)
    setInput(input(div, 'Aller au fichier (Ctrl+P)'), 'ap')
    await flush(React, 40)
    await key(React, input(div, 'Aller au fichier (Ctrl+P)'), { key: 'Enter' })
    await flush(React, 100)
    expect(div.querySelector('textarea[aria-label="Éditeur — app.ts"]')).toBeTruthy()

    await key(React, window, { key: 'o', ctrlKey: true, shiftKey: true })
    await flush(React, 40)
    setInput(input(div, 'Aller au symbole (Ctrl+Shift+O)'), 'g')
    await flush(React, 40)
    await key(React, input(div, 'Aller au symbole (Ctrl+Shift+O)'), { key: 'Enter' })
    await flush(React, 60)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 4, Col 1')

    await key(React, window, { key: 'g', ctrlKey: true })
    await flush(React, 40)
    setInput(input(div, 'Aller à la ligne (Ctrl+G)'), '2')
    await key(React, input(div, 'Aller à la ligne (Ctrl+G)'), { key: 'Enter' })
    await flush(React, 60)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 2, Col 1')

    await key(React, window, { key: 'k', ctrlKey: true })
    await flush(React, 40)
    setInput(div.querySelector('input.skpal-input') as HTMLInputElement, 'trier')
    await flush(React, 40)
    const sortBtn = btn(div, 'Trier les lignes (A → Z)')
    expect(sortBtn).toBeTruthy()
    await click(React, sortBtn!)
    await flush(React, 60)
    const ls = ta.value.split('\n')
    expect(ls).toEqual([...ls].sort((a, b) => a.localeCompare(b, 'fr')))
    expect(div.querySelector('.kd-overlay')).toBeFalsy()

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    const again = await renderApp()
    expect(again.div.querySelector('textarea[aria-label="Éditeur — app.ts"]')).toBeTruthy()
    await React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
  })
})
