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

async function renderApp(fresh = true) {
  const store = await import('../src/apps/taol/store')
  if (fresh) await store.db.table('kv').clear()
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

const click = async (React: typeof import('react'), el: HTMLElement, init: MouseEventInit = {}): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
  })
}

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('Taol — multi-classeurs CRUD, panneau « Mes classeurs », export/import JSON (smoke jsdom, CDC §4.A/§11.E)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('panneau Mes classeurs, renommer, dupliquer, supprimer (2 clics), persistance', async () => {
    const { React, root, div, store } = await renderApp()

    await click(React, btn(div, 'Mes classeurs')!)
    await flush(React, 40)
    const panel = div.querySelector('[data-pop="taolwbs"]') as HTMLElement
    expect(panel).toBeTruthy()
    expect(panel.textContent).toContain('Classeur 1')
    expect(panel.textContent).toContain('(actif)')
    expect(panel.textContent).toContain('1 feuille(s)')
    expect(btn(div, 'Exporter le classeur Classeur 1')).toBeTruthy()

    await click(React, btn(div, 'Renommer le classeur actif')!)
    await flush(React, 40)
    const rin = div.querySelector('input[aria-label="Nom du classeur"]') as HTMLInputElement
    await React.act(async () => {
      setInput(rin, 'Notes 2026')
    })
    await click(React, btn(div, 'Valider le nouveau nom du classeur')!)
    await flush(React, 60)
    expect((div.querySelector('select[aria-label="Classeur actif"]') as HTMLSelectElement).textContent).toContain('Notes 2026')

    await click(React, btn(div, 'Dupliquer le classeur actif')!)
    await flush(React, 120)
    expect((div.querySelector('select[aria-label="Classeur actif"]') as HTMLSelectElement).textContent).toContain('Notes 2026 — copie')
    expect(btn(div, 'Cellule A2')?.textContent).toBe('Ana')
    await flush(React, 550)
    let st = await store.loadState()
    expect(st.wbs.length).toBe(2)
    expect(st.wbs.map((w) => w.name)).toEqual(['Notes 2026', 'Notes 2026 — copie'])
    expect(st.activeId).toBe(st.wbs[1].id)

    await click(React, btn(div, 'Supprimer le classeur actif')!)
    await flush(React, 40)
    await click(React, btn(div, 'Confirmer la suppression du classeur actif')!)
    await flush(React, 120)
    st = await store.loadState()
    expect(st.wbs.length).toBe(1)
    expect(st.wbs[0].name).toBe('Notes 2026')
    expect(st.activeId).toBe(st.wbs[0].id)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('export JSON du classeur (téléchargement capturé) puis import → nouveau classeur, snapshot préalable créé', async () => {
    const { React, root, div, store } = await renderApp()

    let captured: Blob | null = null
    const doc = URL.createObjectURL
    URL.createObjectURL = ((b: Blob) => {
      captured = b
      return 'blob:test'
    }) as typeof URL.createObjectURL
    let downloadedName = ''
    const origClick = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      downloadedName = this.download
    }

    await click(React, btn(div, 'Exporter le classeur actif (JSON)')!)
    await flush(React, 60)
    expect(captured).toBeTruthy()
    expect(downloadedName).toMatch(/^taol-classeur-Classeur 1-\d{4}-\d{2}-\d{2}\.json$/)
    const text = await new Promise<string>((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(String(fr.result))
      fr.onerror = () => rej(fr.error)
      fr.readAsText(captured as unknown as Blob)
    })
    const parsed = JSON.parse(text)
    expect(parsed.format).toBe('skouar-taol-classeur')
    expect(parsed.workbook.sheets[0].cells.B4.f).toBe('MOYENNE(B2:B3)')

    URL.createObjectURL = doc
    HTMLAnchorElement.prototype.click = origClick

    const before = (await store.loadState()).wbs.length
    const file = new File([text], 'import.json', { type: 'application/json' })
    const inp = div.querySelector('input[aria-label="Fichier classeur à importer"]') as HTMLInputElement
    expect(inp).toBeTruthy()
    await React.act(async () => {
      Object.defineProperty(inp, 'files', { value: [file], configurable: true })
      inp.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush(React, 300)
    const st = await store.loadState()
    expect(st.wbs.length).toBe(before + 1)
    expect(st.activeId).toBe(st.wbs[st.wbs.length - 1].id)
    expect((div.querySelector('select[aria-label="Classeur actif"]') as HTMLSelectElement).textContent).toContain('Classeur 1')
    expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(true)
    expect(btn(div, 'Cellule B4')?.textContent).toBe('13.5')

    const bad = new File(['{"format":"non"}'], 'bad.json', { type: 'application/json' })
    await React.act(async () => {
      Object.defineProperty(inp, 'files', { value: [bad], configurable: true })
      inp.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush(React, 200)
    expect(div.querySelector('.toast')?.textContent).toContain('Import impossible')
    expect((await store.loadState()).wbs.length).toBe(before + 1)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)
})
