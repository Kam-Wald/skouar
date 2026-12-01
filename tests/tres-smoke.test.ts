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

beforeEach(() => {
  localStorage.clear()
})

describe('Tres — TR1 fondations (smoke jsdom)', () => {
  it('registry : tuile tres active + base skouar-tres couverte', async () => {
    const { apps, appStoreLoader } = await import('../src/apps/registry')
    const t = apps.find((a) => a.id === 'tres')
    expect(t?.component).toBeTruthy()
    expect(t?.store).toBeTruthy()
    expect(t?.soon).toBeUndefined()
    expect(t?.tag).toBe('dessin & moodboard')
    const { APP_DB_MAP } = await import('../src/shared/db')
    expect(APP_DB_MAP.tres).toBe('skouar-tres')
    const loader = appStoreLoader('tres')
    const { db } = await loader!()
    expect(db.name).toBe('skouar-tres')
  })

  it('accueil : « Nouveau croquis » en un clic ouvre la feuille avec la barre d’outils et les calques', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const TresApp = (await import('../src/apps/tres/TresApp')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/tres'] }, React.createElement(TresApp)))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(div.textContent).toContain('Nouveau croquis')
    expect(div.textContent).toContain('Nouvelle planche')
    const cta = Array.from(div.querySelectorAll('button')).find((b) => b.textContent?.includes('Nouveau croquis')) as HTMLButtonElement
    await React.act(async () => {
      cta.click()
      await new Promise((r) => setTimeout(r, 80))
    })
    expect(div.querySelector('.tres-canvas')).toBeTruthy()
    for (const label of ['Crayon', 'Gomme', 'Sélection', 'Lasso', 'Rectangle', 'Ellipse', 'Ligne', 'Flèche', 'Texte', 'Pipette', 'Annuler', 'Rétablir']) {
      expect(div.querySelector(`[aria-label="${label}"]`)).toBeTruthy()
    }
    expect(div.querySelector('.tres-layer-list .tres-layer-name')).toBeTruthy()
    expect(div.querySelector('.tres-save')?.textContent).toContain('Enregistr')
    root.unmount()
    div.remove()
  })
})
