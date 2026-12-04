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

describe('Ctrl+K — lot P2 (Skeud, Fichorama, Unvez)', () => {
  beforeEach(() => localStorage.clear())

  it('Skeud : Ctrl+K ouvre la palette (import, lot, montage, ZIP)', async () => {
    const { React, root, div } = await boot('/app/skeud', '../src/apps/skeud/SkeudApp', '../src/apps/skeud/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('Importer des images')
    expect(text).toContain('Traitement par lot')
    expect(text).toContain('Montage en planche')
    expect(text).toContain('ZIP')
    await React.act(async () => { root.unmount() })
    div.remove()
  })

  it('Fichorama : Ctrl+K ouvre la palette (vues, catégorie, fiche, filtres)', async () => {
    const { React, root, div } = await boot('/app/fichorama', '../src/apps/fichorama/FichoramaApp', '../src/apps/fichorama/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('Accueil Fichorama')
    expect(text).toContain('Toutes les fiches')
    // filtre flou pour retrouver les commandes au-delà des 12 premières
    const input = p!.querySelector('.skpal-input') as HTMLInputElement
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, 'nouvelle fiche')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await flush(React)
    const items = Array.from(div.querySelectorAll('.skpal-item'))
    expect(items.some((el) => el.textContent?.includes('Nouvelle fiche'))).toBe(true)
    expect(items.some((el) => el.textContent?.includes('Nouvelle catégorie'))).toBe(false)
    await React.act(async () => { root.unmount() })
    div.remove()
  })

  it('Unvez : Ctrl+K ouvre la palette (convertisseur, calculatrice, mémos)', async () => {
    const { React, root, div } = await boot('/app/unvez', '../src/apps/unvez/UnvezApp', '../src/apps/unvez/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('convertisseur')
    expect(text).toContain('calculatrice')
    expect(text).toContain('mémos')
    expect(text).toContain('Nouveau mémo')
    await React.act(async () => { root.unmount() })
    div.remove()
  })
})
