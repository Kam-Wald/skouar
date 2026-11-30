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

const key = async (React: typeof import('react'), target: HTMLElement | Window, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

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

describe('Taol — mise en forme : polices, couleurs, alignements, formats de nombre, commentaire (smoke jsdom, CDC §9.A/§9.B/§7.A)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('barre de mise en forme sur la sélection : gras/italique/souligné, couleurs, alignement, police/taille, formats, commentaire — persistés', async () => {
    const { React, root, div, store } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement

    await click(React, btn(div, 'Cellule B2')!)
    await flush(React, 40)

    await click(React, btn(div, 'Gras')!)
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.style.fontWeight).toBe('bold')
    expect(btn(div, 'Gras')?.classList.contains('on')).toBe(true)
    await click(React, btn(div, 'Italique')!)
    await click(React, btn(div, 'Souligné')!)
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.style.fontStyle).toBe('italic')
    expect(btn(div, 'Cellule B2')?.style.textDecoration).toBe('underline')

    await click(React, btn(div, '#dc2626')!)
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.style.color).toBe('rgb(220, 38, 38)')
    const swatches = Array.from(div.querySelectorAll('button[aria-label="#eab308"]')) as HTMLButtonElement[]
    expect(swatches.length).toBe(3)
    await click(React, swatches[1])
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.style.backgroundColor).toBe('rgb(234, 179, 8)')
    await click(React, btn(div, 'Effacer la couleur de fond')!)
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.style.backgroundColor).toBe('')

    await click(React, btn(div, 'Aligner à droite')!)
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.style.textAlign).toBe('right')

    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Taille de police de la sélection"]') as HTMLInputElement, '20')
    })
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.style.fontSize).toBe('20px')
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Police de la sélection"]') as HTMLSelectElement, 'Inter, system-ui, sans-serif')
    })
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.style.fontFamily).toContain('Inter')

    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Format de nombre"]') as HTMLSelectElement, 'percent')
    })
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.textContent).toMatch(/^1.500 %$/)
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Format de nombre"]') as HTMLSelectElement, 'euro')
    })
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.textContent).toBe('15,00 €')
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Format de nombre"]') as HTMLSelectElement, 'number')
      setInput(div.querySelector('input[aria-label="Nombre de décimales"]') as HTMLInputElement, '3')
    })
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.textContent).toBe('15,000')
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Format de nombre"]') as HTMLSelectElement, 'general')
    })
    await flush(React, 40)
    expect(btn(div, 'Cellule B2')?.textContent).toBe('15')

    await click(React, btn(div, 'Ajouter ou modifier un commentaire')!)
    await flush(React, 40)
    const ta = div.querySelector('textarea[aria-label="Commentaire de la cellule"]') as HTMLTextAreaElement
    expect(ta).toBeTruthy()
    await React.act(async () => {
      setInput(ta, 'à relire avant le conseil')
    })
    await click(React, btn(div, 'Enregistrer le commentaire')!)
    await flush(React, 60)
    const mark = btn(div, 'Cellule B2')?.querySelector('.tl-comment-mark')
    expect(mark?.getAttribute('title')).toBe('à relire avant le conseil')

    await flush(React, 550)
    const st = await store.loadState()
    const s = st.wbs[0].sheets[0].cells.B2?.s
    expect(s?.bold).toBe(true)
    expect(s?.italic).toBe(true)
    expect(s?.underline).toBe(true)
    expect(s?.color).toBe('#dc2626')
    expect(s?.align).toBe('right')
    expect(s?.fontSize).toBe(20)
    expect(s?.fontFamily).toContain('Inter')
    expect(s?.comment).toBe('à relire avant le conseil')

    await key(React, wrap, { key: 'z', ctrlKey: true })
    await flush(React, 60)
    expect(btn(div, 'Cellule B2')?.querySelector('.tl-comment-mark')).toBeFalsy()
    await flush(React, 550)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    const again = await renderApp(false)
    const b2 = btn(again.div, 'Cellule B2')
    expect(b2?.style.fontWeight).toBe('bold')
    expect(b2?.style.color).toBe('rgb(220, 38, 38)')
    expect(b2?.textContent).toBe('15')
    await again.React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
  }, 25000)

  it('format date FR à la saisie (JJ/MM/AAAA affiché) et plage de sélection mise en forme groupée', async () => {
    const { React, root, div, store } = await renderApp()

    await click(React, btn(div, 'Cellule A9')!)
    await typeInCell(React, div, '2', '29/11/2026')
    expect(btn(div, 'Cellule A9')?.textContent).toBe('29/11/2026')

    await click(React, btn(div, 'Cellule B2')!)
    await click(React, btn(div, 'Cellule B4')!, { shiftKey: true })
    await flush(React, 40)
    await click(React, btn(div, 'Gras')!)
    await flush(React, 60)
    expect(btn(div, 'Cellule B2')?.style.fontWeight).toBe('bold')
    expect(btn(div, 'Cellule B3')?.style.fontWeight).toBe('bold')
    expect(btn(div, 'Cellule B4')?.style.fontWeight).toBe('bold')
    await flush(React, 550)
    const st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.B4?.s?.bold).toBe(true)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)
})
