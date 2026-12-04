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

const flush = async (React: typeof import('react'), ms = 120): Promise<void> => {
  await React.act(async () => { await new Promise((r) => setTimeout(r, ms)) })
}

const ctrlK = async (React: typeof import('react')): Promise<void> => {
  await React.act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))
  })
  await flush(React, 80)
}

async function boot(path: string, appImport: string, storeImport?: string) {
  if (storeImport) {
    const store = await import(storeImport)
    if (store.clearAll) await store.clearAll()
    else if (store.db) await store.db.table('kv').clear()
  }
  localStorage.clear()
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const App = (await import(appImport)).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(App)))
  })
  await flush(React, 400)
  return { React, root, div }
}

const pal = (div: HTMLElement): HTMLElement | null => div.querySelector('[data-pop="skouar-cmdpal"]')

describe('Ctrl+K — lot P1 (Skrid, Marge, Taol)', () => {
  beforeEach(() => localStorage.clear())

  it('Skrid : Ctrl+K ouvre la palette commune avec les commandes Skrid', async () => {
    const { React, root, div } = await boot('/app/skrid', '../src/apps/skrid/SkridApp', '../src/apps/skrid/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    expect(p!.querySelector('.skpal-input')).toBeTruthy()
    const labels = Array.from(p!.querySelectorAll('.skpal-item')).map((el) => el.textContent ?? '')
    expect(labels.some((l) => l.includes('Document'))).toBe(true)
    expect(labels.some((l) => l.includes('Enregistrer'))).toBe(true)
    // filtre flou
    const input = p!.querySelector('.skpal-input') as HTMLInputElement
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, 'enregistrer')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await flush(React)
    const items = Array.from(div.querySelectorAll('.skpal-item'))
    expect(items.length).toBeGreaterThanOrEqual(1)
    expect(items[0].textContent).toContain('Enregistrer')
    await React.act(async () => { root.unmount() })
    div.remove()
  })

  it('Marge : Ctrl+K ouvre la palette (bibliothèque + importer)', async () => {
    const { React, root, div } = await boot('/app/marge', '../src/apps/marge/MargeApp', '../src/apps/marge/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('bibliothèque')
    expect(text).toContain('Importer des PDF')
    await React.act(async () => { root.unmount() })
    div.remove()
  })

  it('Taol : Ctrl+K ouvre la palette (onglets ruban + classeur)', async () => {
    const { React, root, div } = await boot('/app/taol', '../src/apps/taol/TaolApp', '../src/apps/taol/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('Accueil')
    expect(text).toContain('Nouveau classeur')
    expect(text).toContain('Nouvelle feuille')
    await React.act(async () => { root.unmount() })
    div.remove()
  })
})
