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

describe('Klevet — KL1 accueil (smoke jsdom)', () => {
  it('affiche les deux actions principales Ouvrir un audio / Enregistrer', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const KlevetApp = (await import('../src/apps/klevet/KlevetApp')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/klevet'] }, React.createElement(KlevetApp)))
    })
    const text = div.textContent ?? ''
    expect(text).toContain('Ouvrir un audio')
    expect(text).toContain('Enregistrer')
    expect(text).toContain('Aucun projet pour l’instant')
    await React.act(async () => {
      root.unmount()
    })
  })
})
