// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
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
  await flush(React, 300)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  const go = async (label: string): Promise<void> => {
    await React.act(async () => {
      btn(label)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(React, 250)
  }
  const tab = async (label: string): Promise<void> => {
    const t = Array.from(div.querySelectorAll('.skrid-ribbon-tab')).find((b) => b.textContent === label) as HTMLButtonElement | undefined
    await React.act(async () => {
      t!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(React, 150)
  }
  return { React, root, div, store, btn, go, tab }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const setEditor = async (React: typeof import('react'), div: HTMLElement, html: string): Promise<void> => {
  const ed = div.querySelector('.skrid-editor') as HTMLElement
  await React.act(async () => {
    ed.innerHTML = html
    ed.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const state = async (store: typeof import('../src/apps/skrid/store')) => (await store.db.kv.get('state'))!.value as import('../src/apps/skrid/store').SkridState

const settle = async (React: typeof import('react')): Promise<void> => {
  await flush(React, 350)
  await flush(React, 700)
}

const readBlobText = (b: Blob): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result ?? ''))
    r.onerror = () => rej(r.error)
    r.readAsText(b, 'UTF-8')
  })

describe('Skrid — S4 (smoke jsdom, CDC §4.D/4.E/4.F/11.B/11.C)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skrid/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('export livre PDF (octets %PDF capturés) + options PDF persistées', async () => {
    const { React, root, div, store, btn, go } = await renderApp()
    let captured: Blob | null = null
    ;(URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => {
      captured = b
      return 'blob:test'
    }
    ;(URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => {}
    await go('Accueil')
    await click(React, btn('Exporter le livre en PDF')!)
    await flush(React, 300)
    expect(captured).toBeTruthy()
    const txt = await readBlobText(captured as unknown as Blob)
    expect(txt.startsWith('%PDF-1.4')).toBe(true)
    expect(txt).toContain('Chapitre 1')

    await click(React, btn('Options PDF du livre')!)
    await flush(React, 200)
    const toc = div.querySelector('input[aria-label="Sommaire automatique"]') as HTMLInputElement
    expect(toc).toBeTruthy()
    await click(React, toc)
    await flush(React, 500)
    const st = await state(store)
    expect(st.pdf?.toc).toBe(true)
    await React.act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await flush(React, 150)
    expect(div.querySelector('.skrid-pdf-opts')).toBeFalsy()
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('historique de versions : snapshots, comparaison diff, restauration + snapshot « avant restauration »', async () => {
    const { React, root, div, store, btn, tab } = await renderApp()
    await tab('Export')
    await click(React, btn('Historique des versions de la page')!)
    await flush(React, 300)
    expect(div.querySelector('.skrid-ver-pop')).toBeTruthy()
    await click(React, btn('Créer un snapshot maintenant')!)
    await flush(React, 400)
    expect(div.querySelectorAll('.skrid-ver-item').length).toBe(1)

    await setEditor(React, div, '<p>version modifiee</p>')
    await flush(React, 500)
    await click(React, btn('Créer un snapshot maintenant')!)
    await flush(React, 400)
    expect(div.querySelectorAll('.skrid-ver-item').length).toBe(2)

    await click(React, div.querySelectorAll('.skrid-ver-item')[1].querySelector('button[aria-label^="Comparer"]') as HTMLElement)
    await flush(React, 200)
    expect(div.querySelector('.skrid-ver-diff')).toBeTruthy()
    expect(div.querySelector('.skrid-ver-diff')!.textContent).toContain('modifiee')

    const st0 = await state(store)
    const curId = st0.currentId!
    await click(React, div.querySelectorAll('.skrid-ver-item')[1].querySelector('button[aria-label^="Restaurer"]') as HTMLElement)
    await settle(React)
    const st1 = await state(store)
    expect(st1.docs.find((d) => d.id === curId)!.content).not.toContain('modifiee')
    const pre = await store.db.kv.get(`ver:pre:${curId}`)
    expect(pre?.value && (pre.value as { label: string }).label).toBe('avant restauration')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('fusion de 2 chapitres : confirmation, contenu combiné, annulation rapide restaure', async () => {
    const { React, root, div, store, btn, go } = await renderApp()
    await go('Accueil')
    await go('Nouveau chapitre')
    await go('Nouveau chapitre')
    let st = await state(store)
    expect(st.docs.filter((d) => d.kind === 'chapter').length).toBe(2)

    const openRows = (): HTMLButtonElement[] =>
      Array.from(div.querySelectorAll('.skrid-plan-item')) as HTMLButtonElement[]
    await click(React, openRows()[1])
    await flush(React, 300)
    await setEditor(React, div, '<p>AAA</p>')
    await flush(React, 500)
    await go('Accueil')
    await click(React, openRows()[2])
    await flush(React, 300)
    await setEditor(React, div, '<p>BBB</p>')
    await flush(React, 500)

    await go('Accueil')
    const boxes = Array.from(div.querySelectorAll('input[aria-label^="Sélectionner"]')) as HTMLInputElement[]
    expect(boxes.length).toBe(2)
    await click(React, boxes[0])
    await click(React, boxes[1])
    await flush(React, 250)
    await click(React, btn('Fusionner les 2 chapitres sélectionnés')!)
    await flush(React, 250)
    expect(div.querySelector('.skrid-merge-confirm')!.textContent).toContain('mots')
    await click(React, btn('Confirmer la fusion')!)
    await flush(React, 500)
    st = await state(store)
    const after = st.docs.filter((d) => d.kind === 'chapter')
    expect(after.length).toBe(1)
    expect(after[0].content).toContain('AAA')
    expect(after[0].content).toContain('BBB')
    await click(React, btn('Annuler la fusion effectuée')!)
    await flush(React, 500)
    st = await state(store)
    expect(st.docs.filter((d) => d.kind === 'chapter').length).toBe(2)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)

  it('multi-livres : créer (page blanche), dupliquer, supprimer + annuler ; import .html → nouvelle page + snapshot preImport', async () => {
    const { React, root, div, store, btn, go, tab } = await renderApp()
    await click(React, btn('Nouveau livre')!)
    await flush(React, 600)
    let st = await state(store)
    expect(st.bookTitle).toBe('Livre 2')
    expect(st.docs.length).toBe(1)
    expect(st.docs[0].title).toBe('Page 1')
    let books = (await store.loadBooks()).books
    expect(books.length).toBe(2)

    await click(React, btn('Dupliquer le livre')!)
    await flush(React, 600)
    books = (await store.loadBooks()).books
    expect(books.length).toBe(3)
    expect(books[2].title).toBe('Livre 2 (copie)')

    await click(React, btn('Supprimer le livre')!)
    await flush(React, 250)
    expect(div.textContent).toContain('Supprimer « Livre 2 (copie) »')
    await click(React, btn('Confirmer la suppression du livre')!)
    await flush(React, 600)
    books = (await store.loadBooks()).books
    expect(books.length).toBe(2)
    await click(React, btn('Annuler la suppression du livre effectuée')!)
    await flush(React, 600)
    books = (await store.loadBooks()).books
    expect(books.length).toBe(3)

    await go(`Ouvrir la page ${(await state(store)).docs[0].title}`)
    await tab('Export')
    const inp = div.querySelector('input[aria-label="Importer un document (.docx, .doc, .html)"]') as HTMLInputElement
    expect(inp).toBeTruthy()
    const f = new File(['<html><body><p>Importe test</p></body></html>'], 'rapport.html', { type: 'text/html' })
    await React.act(async () => {
      Object.defineProperty(inp, 'files', { value: [f], configurable: true })
      inp.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle(React)
    st = await state(store)
    const imp = st.docs.find((d) => d.title === 'rapport')
    expect(imp).toBeTruthy()
    expect(imp!.content).toContain('Importe test')
    expect(st.currentId).toBe(imp!.id)
    expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(true)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)
})
