// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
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

async function renderApp() {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const TassouApp = (await import('../src/apps/tassou/TassouApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/tassou'] }, React.createElement(TassouApp)))
  })
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, 30))
  })
  return { React, root, div }
}

describe('Tassou — fondations (smoke jsdom)', () => {
  it('registry : la tuile tassou remplace kemm et est câblée', async () => {
    const { apps } = await import('../src/apps/registry')
    const t = apps.find((a) => a.id === 'tassou')
    expect(t).toBeTruthy()
    expect(t?.component).toBeTruthy()
    expect(t?.store).toBeTruthy()
    expect(t?.soon).toBeUndefined()
    expect(t?.name).toBe('Tassou')
    expect(t?.tag).toBe('conversion & compression')
    expect(apps.find((a) => a.id === 'kemm')).toBeUndefined()
  })

  it('APP_DB_MAP couvre tassou', async () => {
    const { APP_DB_MAP } = await import('../src/shared/db')
    expect(APP_DB_MAP.tassou).toBe('skouar-tassou')
  })

  it('rend l’écran principal : zone de dépôt, profils, file, historique', async () => {
    const { div } = await renderApp()
    const html = div.innerHTML
    expect(html).toContain('Dépose tes fichiers ici')
    expect(html).toContain('Parcourir')
    for (const p of ['Web', 'Email', 'Archive Skouar', 'Audio léger', 'Bibliothèque Karneto']) expect(html).toContain(p)
    expect(html).toContain('File')
    expect(html).toContain('Historique')
    expect(html).toContain('Vider la file')
    expect(html).toContain('Image PNG exemple')
  })

  it('la préférence d’ordre du launcher migre kemm → tassou', async () => {
    localStorage.setItem('skouar:launcher:order', JSON.stringify(['kemm', 'skrid']))
    const { loadLauncherOrder } = await import('../src/shared/launcherOrder')
    expect(loadLauncherOrder()).toEqual(['tassou', 'skrid'])
    localStorage.removeItem('skouar:launcher:order')
  })
})
