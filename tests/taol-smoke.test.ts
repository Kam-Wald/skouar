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

const flush = async (React: typeof import('react'), ms = 90) =>
  React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

async function renderApp() {
  const store = await import('../src/apps/taol/store')
  await store.db.table('kv').clear()
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const TaolApp = (await import('../src/apps/taol/TaolApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/taol'] }, React.createElement(TaolApp)))
  })
  await flush(React, 150)
  return { React, root, div, store }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const tabBtn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('.tl-tabs button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    ;(el as HTMLButtonElement).click()
  })
}

describe('Taol — fondations (smoke jsdom, CDC §1/§4.C/§12.A)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
  })

  it('tuile → /app/taol : seed visible (Ana, 15, =MOYENNE(B2:B3)), clic cellule persisté, nouveau classeur, onglet feuille', async () => {
    const { React, root, div, store } = await renderApp()

    const sel = div.querySelector('select[aria-label="Classeur actif"]') as HTMLSelectElement
    expect(sel).toBeTruthy()
    expect(Array.from(sel.options).map((o) => o.textContent)).toEqual(['Classeur 1'])
    expect(tabBtn(div, 'Feuille Feuil 1')).toBeTruthy()
    expect(btn(div, 'Cellule A2')?.textContent).toBe('Ana')
    expect(btn(div, 'Cellule B2')?.textContent).toBe('15')
    expect(btn(div, 'Cellule B4')?.textContent).toBe('13.5')

    await click(React, btn(div, 'Cellule B2')!)
    await flush(React, 40)
    expect(div.querySelector('.tl-status')?.textContent).toContain('Cellule B2')
    await flush(React, 550)
    const st = await store.loadState()
    expect(st.wbs[0].activeCell).toBe('B2')

    await click(React, btn(div, 'Nouveau classeur')!)
    await flush(React, 120)
    const sel2 = div.querySelector('select[aria-label="Classeur actif"]') as HTMLSelectElement
    expect(Array.from(sel2.options).map((o) => o.textContent)).toEqual(['Classeur 1', 'Nouveau classeur'])
    expect(sel2.value).toBeTruthy()
    expect((await store.listWorkbooks()).length).toBe(2)

    await click(React, tabBtn(div, 'Feuille Feuil 1')!)
    await flush(React, 60)
    expect(tabBtn(div, 'Feuille Feuil 1')?.getAttribute('aria-selected')).toBe('true')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
