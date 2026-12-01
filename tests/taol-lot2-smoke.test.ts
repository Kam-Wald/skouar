// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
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

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function renderApp() {
  const store = await import('../src/apps/taol/store')
  await store.flushAllSaves()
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
  await flush(React, 200)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  return { React, root, div, store, btn }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const key = async (React: typeof import('react'), target: HTMLElement | Window, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const setInput = (el: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const typeInCell = async (React: typeof import('react'), div: HTMLElement, firstChar: string, fullText: string): Promise<void> => {
  const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
  await key(React, wrap, { key: firstChar })
  await flush(React, 40)
  const ed = div.querySelector('.tl-celledit') as HTMLInputElement
  expect(ed).toBeTruthy()
  await React.act(async () => {
    setInput(ed, fullText)
  })
  await key(React, ed, { key: 'Enter' })
  await flush(React, 60)
}

const statusText = (div: HTMLElement): string => div.querySelector('.tl-status')?.textContent ?? ''

describe('Taol — lot 2 : barre de statut d’enregistrement réelle (smoke jsdom)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.flushAllSaves()
    await store.db.table('kv').clear()
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    const store = await import('../src/apps/taol/store')
    await store.flushAllSaves()
    await store.db.table('kv').clear()
  })

  it('édition → « Enregistrement… » immédiat, puis « sauvegardé à HH:MM » après l’écriture réelle (critère 5)', async () => {
    const { React, root, div, store, btn } = await renderApp()
    await click(React, btn('Cellule A5')!)
    await typeInCell(React, div, '7', '77')
    expect(statusText(div)).toContain('Enregistrement…')
    expect(statusText(div)).not.toContain('sauvegardé à')
    await flush(React, 550)
    expect(statusText(div)).toContain('sauvegardé à')
    const st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.A5?.v).toBe(77)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('échec d’écriture → « Échec — Réessayer », retry → « sauvegardé », valeur en base (critère 5)', async () => {
    const { React, root, div, store, btn } = await renderApp()
    const st0 = await store.loadState()
    const w = st0.wbs[0]
    let fail = true
    const orig = store.kv.saveKV.bind(store.kv)
    vi.spyOn(store.kv, 'saveKV').mockImplementation((k: string, v: unknown) => {
      if (fail && k === store.wbKey(w.id)) return Promise.reject(new Error('quota'))
      return orig(k, v)
    })
    await click(React, btn('Cellule A5')!)
    await typeInCell(React, div, '9', '99')
    await flush(React, 550)
    expect(statusText(div)).toContain("Échec de l'enregistrement")
    const retry = btn("Réessayer l'enregistrement")
    expect(retry).toBeTruthy()
    let st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.A5?.v).not.toBe(99)
    fail = false
    await click(React, retry!)
    await flush(React, 300)
    expect(statusText(div)).toContain('sauvegardé à')
    st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.A5?.v).toBe(99)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('édition puis démontage immédiat (retour lanceur) : la valeur est écrite quand même', async () => {
    const { React, root, div, store, btn } = await renderApp()
    await click(React, btn('Cellule A5')!)
    await typeInCell(React, div, '5', '55')
    await React.act(async () => {
      root.unmount()
    })
    await sleep(300)
    const st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.A5?.v).toBe(55)
    div.remove()
  })
})
