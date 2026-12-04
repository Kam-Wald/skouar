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
  const store = await import('../src/apps/skrid/store')
  await store.clearAll()
  localStorage.clear()
  localStorage.setItem('skouar:skrid:mode', 'roman')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const SkridApp = (await import('../src/apps/skrid/SkridApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/skrid'] }, React.createElement(SkridApp)))
  })
  await flush(React, 250)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  return { React, root, div, store, btn }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const setEditorHtml = async (React: typeof import('react'), div: HTMLElement, html: string): Promise<void> => {
  const ed = div.querySelector('.skrid-editor') as HTMLDivElement
  await React.act(async () => {
    ed.innerHTML = html
    ed.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const state = async (store: typeof import('../src/apps/skrid/store')): Promise<import('../src/apps/skrid/store').SkridState> =>
  (await store.db.kv.get('state'))!.value as import('../src/apps/skrid/store').SkridState

const selectBook = async (React: typeof import('react'), div: HTMLElement, value: string): Promise<void> => {
  const sel = div.querySelector('select[aria-label="Livre courant"]') as HTMLSelectElement
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(sel, value)
    sel.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('Skrid — lot 2 : persistance aux transitions (smoke jsdom)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skrid/store')
    await store.clearAll()
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('créer une page + taper, puis quitter immédiatement (démontage) : tout est relu depuis IndexedDB (critère 1)', async () => {
    const { React, root, div, store, btn } = await renderApp()
    await click(React, btn('Nouvelle page')!)
    await flush(React, 30)
    await setEditorHtml(React, div, '<p>bonjour lot 2</p>')
    const bookId = ((await store.db.kv.get('currentBook'))!.value as string) ?? ''
    await React.act(async () => {
      root.unmount()
    })
    await sleep(300)
    const st = await state(store)
    const page = st.docs.find((d) => d.title === 'Page 1')
    expect(page).toBeTruthy()
    expect(page!.content).toBe('<p>bonjour lot 2</p>')
    const parked = (await store.db.kv.get(`book:${bookId}`))!.value as import('../src/apps/skrid/store').SkridState
    expect(parked.docs.find((d) => d.id === page!.id)?.content).toBe('<p>bonjour lot 2</p>')
    div.remove()
  })

  it('deux livres modifiés en passant rapidement de l’un à l’autre : chacun retrouve son contenu (critère 2)', async () => {
    const { React, root, div, store, btn } = await renderApp()
    const sel = div.querySelector('select[aria-label="Livre courant"]') as HTMLSelectElement
    const idA = sel.value
    await setEditorHtml(React, div, '<p>CONTENU A</p>')
    await click(React, btn('Nouveau livre')!)
    await flush(React, 250)
    const idB = (div.querySelector('select[aria-label="Livre courant"]') as HTMLSelectElement).value
    expect(idB).not.toBe(idA)
    await setEditorHtml(React, div, '<p>CONTENU B</p>')
    await selectBook(React, div, idA)
    await flush(React, 250)
    expect((div.querySelector('.skrid-editor') as HTMLDivElement).innerHTML).toContain('CONTENU A')
    await selectBook(React, div, idB)
    await flush(React, 250)
    expect((div.querySelector('.skrid-editor') as HTMLDivElement).innerHTML).toContain('CONTENU B')
    const a = (await store.db.kv.get(`book:${idA}`))!.value as import('../src/apps/skrid/store').SkridState
    const b = (await store.db.kv.get(`book:${idB}`))!.value as import('../src/apps/skrid/store').SkridState
    expect(a.docs.some((d) => d.content.includes('CONTENU A'))).toBe(true)
    expect(b.docs.some((d) => d.content.includes('CONTENU B'))).toBe(true)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('écriture en échec : bannière + brouillon conservé, Réessayer → enregistré (critère 5)', async () => {
    const { React, root, div, store, btn } = await renderApp()
    const origPut = store.db.kv.put.bind(store.db.kv)
    let fail = true
    vi.spyOn(store.db.kv, 'put').mockImplementation((...args: Parameters<typeof origPut>) => {
      if (fail && (args[0] as { key?: string }).key === 'state') return Promise.reject(new Error('quota'))
      return origPut(...args)
    })
    await setEditorHtml(React, div, '<p>texte en échec</p>')
    await flush(React, 400)
    const alert = div.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain("Échec de l'enregistrement")
    expect(btn('Réessayer l\'enregistrement')).toBeTruthy()
    const before = await state(store)
    expect(before.docs.some((d) => d.content.includes('texte en échec'))).toBe(false)
    fail = false
    await click(React, btn("Réessayer l'enregistrement")!)
    await flush(React, 300)
    expect(div.querySelector('[role="alert"]')).toBeNull()
    const after = await state(store)
    expect(after.docs.some((d) => d.content.includes('texte en échec'))).toBe(true)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
