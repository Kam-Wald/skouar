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

const flush = async (React: typeof import('react'), ms = 50) =>
  React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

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
  await flush(React, 80)
  return { React, root, div }
}

describe('Kod — squelette (smoke jsdom, vrais clics)', () => {
  it('rend le shell AppShell : projet « Mon projet » créé à la volée, sélecteur + arbre vide, toast skouar:toast', async () => {
    const { React, root, div } = await renderApp()
    const sel = div.querySelector('select[aria-label="Projet actif"]') as HTMLSelectElement
    expect(sel).toBeTruthy()
    expect(sel.options.length).toBe(1)
    expect(sel.options[0].textContent).toBe('Mon projet')
    expect(div.querySelector('.kd-view h2')?.textContent).toContain('Mon projet')
    expect(div.textContent).toContain('Aucun fichier.')
    expect(div.querySelector('button[aria-label="Nouveau fichier"]')).toBeTruthy()
    expect(div.querySelector('button[aria-label="Nouveau dossier"]')).toBeTruthy()
    expect(div.querySelector('button[aria-label="Corbeille"]')).toBeTruthy()
    await React.act(async () => {
      window.dispatchEvent(new CustomEvent('skouar:toast', { detail: 'Test toast kod' }))
    })
    await flush(React, 30)
    expect(div.querySelector('.toast')?.textContent).toContain('Test toast kod')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
