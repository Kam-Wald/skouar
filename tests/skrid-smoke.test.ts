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

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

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

const setInput = (el: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('Skrid — S1 fondations (smoke jsdom, CDC §1/§4)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skrid/store')
    await store.clearAll()
    localStorage.clear()
  })

  it('sidebar : seed « Mon livre » + « Chapitre 1 » ; nouvelle page persistée ; renommage du livre ; ouvrir ; dupliquer ; supprimer avec confirmation', async () => {
    const { React, root, div, store, btn } = await renderApp()
    expect((div.querySelector('input[aria-label="Titre du livre"]') as HTMLInputElement).value).toBe('Mon livre')
    expect(btn('Ouvrir la page Chapitre 1')).toBeTruthy()

    await click(React, btn('Nouvelle page')!)
    await flush(React, 350)
    expect(btn('Ouvrir la page Page 1')).toBeTruthy()
    let st = (await store.db.kv.get('state'))!.value as { docs: { id: string; title: string }[]; currentId: string | null; bookTitle: string }
    expect(st.docs.length).toBe(2)
    expect(st.currentId).toBe(st.docs[1].id)
    expect(btn('Ouvrir la page Page 1')!.getAttribute('aria-current')).toBe('page')

    const title = div.querySelector('input[aria-label="Titre du livre"]') as HTMLInputElement
    await React.act(async () => {
      setInput(title, 'Roman policier')
    })
    await React.act(async () => {
      title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await flush(React, 350)
    st = (await store.db.kv.get('state'))!.value as { bookTitle: string }
    expect(st.bookTitle).toBe('Roman policier')

    await click(React, btn('Ouvrir la page Chapitre 1')!)
    await flush(React, 300)
    expect(btn('Ouvrir la page Chapitre 1')!.getAttribute('aria-current')).toBe('page')

    await click(React, btn('Dupliquer la page Chapitre 1')!)
    await flush(React, 350)
    expect(btn('Ouvrir la page Chapitre 1 (copie)')).toBeTruthy()
    st = (await store.db.kv.get('state'))!.value as { docs: unknown[] }
    expect(st.docs.length).toBe(3)

    await click(React, btn('Supprimer la page Page 1')!)
    await flush(React, 250)
    expect(btn('Confirmer la suppression de Page 1')).toBeTruthy()
    await click(React, btn('Annuler la suppression')!)
    await flush(React, 250)
    st = (await store.db.kv.get('state'))!.value as { docs: unknown[] }
    expect(st.docs.length).toBe(3)

    await click(React, btn('Supprimer la page Page 1')!)
    await flush(React, 250)
    await click(React, btn('Confirmer la suppression de Page 1')!)
    await flush(React, 350)
    st = (await store.db.kv.get('state'))!.value as { docs: { title: string }[] }
    expect(st.docs.length).toBe(2)
    expect(btn('Ouvrir la page Page 1')).toBeFalsy()

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)
})
