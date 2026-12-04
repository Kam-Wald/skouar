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

describe('Ctrl+K — lot P4 (Tres, Klevet, Trameflash, Kod)', () => {
  beforeEach(() => localStorage.clear())

  it('Tres : Ctrl+K ouvre la palette (accueil, croquis, planches, projets)', async () => {
    const { React, root, div } = await boot('/app/tres', '../src/apps/tres/TresApp', '../src/apps/tres/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('Accueil Tres')
    expect(text).toContain('Nouveau croquis')
    expect(text).toContain('planche')
    expect(text).toContain('.tres.zip')
    await React.act(async () => { root.unmount() })
    div.remove()
  })

  it('Klevet : Ctrl+K ouvre la palette (accueil, enregistrement, audio, projets)', async () => {
    const { React, root, div } = await boot('/app/klevet', '../src/apps/klevet/KlevetApp', '../src/apps/klevet/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('Accueil Klevet')
    expect(text).toContain('Nouvel enregistrement')
    expect(text).toContain('fichier audio')
    expect(text).toContain('.klevet.zip')
    await React.act(async () => { root.unmount() })
    div.remove()
  })

  it('Trameflash : Ctrl+K ouvre la palette (accueil, projet, zip)', async () => {
    const { React, root, div } = await boot('/app/trameflash', '../src/apps/trameflash/TrameflashApp', '../src/apps/trameflash/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('Accueil Trameflash')
    expect(text).toContain('Nouveau projet')
    expect(text).toContain('.trameflash.zip')
    await React.act(async () => { root.unmount() })
    div.remove()
  })

  it('Kod : Ctrl+K ouvre la palette commune (commandes)', async () => {
    const { React, root, div } = await boot('/app/kod', '../src/apps/kod/KodApp', '../src/apps/kod/store')
    await ctrlK(React)
    const p = pal(div)
    expect(p).toBeTruthy()
    const text = p!.textContent ?? ''
    expect(text).toContain('Trier les lignes')
    expect(text).toContain('MAJUSCULES')
    await React.act(async () => { root.unmount() })
    div.remove()
  })
})
