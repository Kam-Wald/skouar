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

describe('Tassou — T5 : sauvegarde globale et persistance', () => {
  it('appStoreLoader("tassou") expose la base skouar-tassou (intégration sauvegarde globale)', async () => {
    const { appStoreLoader } = await import('../src/apps/registry')
    const loader = appStoreLoader('tassou')
    expect(loader).toBeTruthy()
    const { db } = await loader!()
    expect(db.name).toBe('skouar-tassou')
    expect(db.tables.map((t) => t.name).sort()).toEqual(['kv', 'profiles', 'recentJobs'])
  })

  it('aller-retour JSON des données Tassou (profils + historique, sans fichiers)', async () => {
    const { exportData, parseBackup } = await import('../src/apps/tassou/io')
    const profiles = [{ id: 'p1', name: 'Mon profil', sourceKind: 'image' as const, targetId: 'webp', options: { quality: 'balanced' }, createdAt: 1 }]
    const jobs = [{ id: 'j1', createdAt: 2, name: 'photo.png', fromFormat: 'png', toFormat: 'webp', fromSize: 1000, toSize: 400, status: 'done' as const }]
    const json = exportData(profiles, jobs, { namingPrefix: 'web-' })
    const b = parseBackup(json)
    expect(b.app).toBe('tassou')
    expect(b.profiles).toHaveLength(1)
    expect(b.recentJobs[0].toSize).toBe(400)
    expect(json).not.toContain('blob')
  })
})
