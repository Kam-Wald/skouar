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
  await flush(React, 60)
  const sideBtn = (t: string) => Array.from(div.querySelectorAll('.blocs-sidebar button')).find((b) => b.textContent?.trim() === t) as HTMLButtonElement
  return { React, root, div, sideBtn }
}

describe('Kod — squelette (smoke jsdom, vrais clics)', () => {
  it('rend le shell AppShell : sidebar « Projets » + « Mon projet » créé à la volée, vue d’accueil, toast skouar:toast', async () => {
    const { React, root, div, sideBtn } = await renderApp()
    expect(div.querySelector('.kd-view h2')?.textContent).toContain('Kod')
    expect(sideBtn('Mon projet')).toBeTruthy()
    expect(div.querySelector('.kd-view')?.textContent).toContain('1 projet')
    await React.act(async () => {
      window.dispatchEvent(new CustomEvent('skouar:toast', { detail: 'Test toast kod' }))
    })
    await flush(React, 30)
    expect(div.querySelector('.toast')?.textContent).toContain('Test toast kod')
    root.unmount()
    div.remove()
  })
})
