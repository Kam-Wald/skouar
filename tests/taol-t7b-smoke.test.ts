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

const btnPrefix = (div: HTMLElement, prefix: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') ?? '').startsWith(prefix)) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement, init: MouseEventInit = {}): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
  })
}

const key = async (React: typeof import('react'), target: HTMLElement | Window, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const openTab = async (React: typeof import('react'), div: HTMLElement, label: string): Promise<void> => {
  await click(React, btn(div, `Onglet ${label}`)!)
  await flush(React, 40)
}

const tabBtn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('.tl-tabs button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const setSelect = (el: HTMLSelectElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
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

describe('Taol — versions du classeur, CSV FR export/import, impression (smoke jsdom, CDC §4.D/§11.A/§11.B/§11.D)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('historique des versions : snapshot à la modif structurelle, comparaison avant restauration, snapshot « avant restauration » (CDC §4.D)', async () => {
    const { React, root, div, store } = await renderApp()

    await click(React, btn(div, 'Menu ligne 2')!)
    await flush(React, 40)
    await click(React, btn(div, 'Insérer une ligne avant 2')!)
    await flush(React, 100)

    await click(React, btn(div, 'Cellule A1')!)
    await typeInCell(React, div, 'T', 'Test')
    expect(btn(div, 'Cellule A1')?.textContent).toBe('Test')

    await openTab(React, div, 'Affichage')
    await click(React, btn(div, 'Historique des versions du classeur')!)
    await flush(React, 150)
    const panel = div.querySelector('[data-pop="taolver"]') as HTMLElement
    expect(panel).toBeTruthy()
    expect(panel.textContent).toContain('(1/50)')
    const restoreBtn = btnPrefix(div, 'Restaurer la version du')
    expect(restoreBtn).toBeTruthy()
    await click(React, restoreBtn!)
    await flush(React, 60)
    expect(panel.textContent).toContain('Cellules modifiées')
    expect(panel.textContent).toContain('A1')
    await click(React, btn(div, 'Confirmer la restauration de la version')!)
    await flush(React, 150)
    expect(btn(div, 'Cellule A1')?.textContent).toBe('Élève')
    await flush(React, 550)
    const st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.A1?.v).toBe('Élève')
    const pre = await store.loadPreRestore(st.wbs[0].id)
    expect(pre?.label).toBe('avant restauration')
    expect(pre?.wb.sheets[0].cells.A1?.v).toBe('Test')
    const vers = await store.listVersions(st.wbs[0].id)
    expect(vers.length).toBe(1)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('export CSV FR (BOM, ;, virgule décimale) + import CSV → nouvelle feuille, rien d’écrasé (CDC §11.A/§11.B)', async () => {
    const { React, root, div, store } = await renderApp()

    let captured: Blob | null = null
    URL.createObjectURL = ((b: Blob) => {
      captured = b
      return 'blob:csv'
    }) as typeof URL.createObjectURL
    await openTab(React, div, 'Données')
    await click(React, btn(div, 'Exporter la feuille active en CSV')!)
    await flush(React, 60)
    expect(captured).toBeTruthy()
    const csv = await new Promise<string>((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(String(fr.result))
      fr.onerror = () => rej(fr.error)
      fr.readAsText(captured as unknown as Blob, 'UTF-8')
    })
    expect(csv).toContain('Élève;Note')
    expect(csv).toContain('Ana;15')
    expect(csv).toContain('Moyenne;13,5')

    await openTab(React, div, 'Données')
    const inp = div.querySelector('input[aria-label="Fichier CSV à importer"]') as HTMLInputElement
    const file = new File(['Nom;Valeur\nx;1,5\ny;29/11/2026\n'], 'data.csv', { type: 'text/csv' })
    await React.act(async () => {
      Object.defineProperty(inp, 'files', { value: [file], configurable: true })
      inp.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush(React, 300)
    expect(tabBtn(div, 'Feuille data')?.getAttribute('aria-selected')).toBe('true')
    expect(btn(div, 'Cellule A1')?.textContent).toBe('Nom')
    expect(btn(div, 'Cellule B2')?.textContent).toBe('1.5')
    expect(btn(div, 'Cellule B3')?.textContent).toBe('29/11/2026')
    expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(true)
    await flush(React, 550)
    const st = await store.loadState()
    expect(st.wbs[0].sheets.length).toBe(2)
    expect(st.wbs[0].sheets[0].cells.A1?.v).toBe('Élève')
    expect(st.wbs[0].sheets[1].name).toBe('data')
    expect(st.wbs[0].sheets[1].cells.B2?.v).toBe(1.5)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('impression/PDF : options (paysage, ajuster, répéter en-tête, zone = sélection) appliquées puis nettoyées (CDC §11.D)', async () => {
    const { React, root, div } = await renderApp()

    let printed = false
    const origPrint = window.print
    window.print = () => {
      printed = true
    }

    await click(React, btn(div, 'Cellule A1')!)
    await click(React, btn(div, 'Cellule B2')!, { shiftKey: true })
    await flush(React, 40)
    await openTab(React, div, 'Affichage')
    await click(React, btn(div, 'Imprimer ou exporter en PDF')!)
    await flush(React, 40)
    const panel = div.querySelector('[data-pop="taolprint"]') as HTMLElement
    expect(panel).toBeTruthy()
    await React.act(async () => {
      setSelect(panel.querySelector('select[aria-label="Orientation d\'impression"]') as HTMLSelectElement, 'landscape')
    })
    await click(React, panel.querySelector('input[aria-label="Imprimer uniquement la sélection"]') as HTMLInputElement)
    await flush(React, 40)
    await click(React, btn(div, "Lancer l'impression")!)
    await flush(React, 80)
    expect(printed).toBe(true)
    const styleEl = document.getElementById('taol-print-css') as HTMLStyleElement
    expect(styleEl).toBeTruthy()
    expect(styleEl.textContent).toContain('landscape')
    expect(styleEl.textContent).toContain('table-header-group')
    expect(styleEl.textContent).toContain('tl-print-hide')
    expect(btn(div, 'Cellule A1')?.closest('td')?.classList.contains('tl-print-hide')).toBe(false)
    expect(btn(div, 'Cellule C5')?.closest('td')?.classList.contains('tl-print-hide')).toBe(true)

    await React.act(async () => {
      window.dispatchEvent(new Event('afterprint'))
    })
    await flush(React, 40)
    expect(document.getElementById('taol-print-css')).toBeFalsy()
    expect(btn(div, 'Cellule C5')?.closest('td')?.classList.contains('tl-print-hide')).toBe(false)

    window.print = origPrint
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)
})
