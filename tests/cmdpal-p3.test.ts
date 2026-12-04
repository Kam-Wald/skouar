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

async function boot(path: string, appImport: string, storeImport?: string, setup?: () => void) {
  if (storeImport) {
    const store = await import(storeImport)
    if (store.clearAll) await store.clearAll()
    else if (store.db) await store.db.table('kv').clear()
  }
  localStorage.clear()
  setup?.()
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

describe('Ctrl+K — lot P3 (Racine, Suricate, Tassou)', () => {
  beforeEach(() => localStorage.clear())

  it('Racine : Ctrl+K ouvre la palette (vues + journal + sauvegardes)', async () => {
    const { React, root, div } = await boot('/app/racine', '../src/apps/racine/RacineApp', '../src/apps/racine/store', () => localStorage.setItem('skouar:settings', JSON.stringify({ apps: { racine: { onboarded: true, trackers: {} } } })))
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('journal')
    expect(text).toContain('Courbes')
    expect(text).toContain('Nouvelle note au journal')
    expect(text).toContain('JSON')
    await React.act(async () => { root.unmount() })
    div.remove()
  })

  it('Suricate : Ctrl+K ouvre la palette (vues + compagnon + export/import)', async () => {
    const { React, root, div } = await boot('/app/suricate', '../src/apps/suricate/SuricateApp', '../src/apps/suricate/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('Aujourd’hui')
    expect(text).toContain('Nouveau compagnon')
    expect(text).toContain('Exporter les données')
    expect(text).toContain('Importer une sauvegarde')
    await React.act(async () => { root.unmount() })
    div.remove()
  })

  it('Tassou : Ctrl+K ouvre la palette (import, file, historique)', async () => {
    const { React, root, div } = await boot('/app/tassou', '../src/apps/tassou/TassouApp', '../src/apps/tassou/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('Importer des fichiers')
    expect(text).toContain('Vider la file')
    expect(text).toContain('historique')
    await React.act(async () => { root.unmount() })
    div.remove()
  })
})
