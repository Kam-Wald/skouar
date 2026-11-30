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

const mousedown = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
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

const editCell = async (React: typeof import('react'), div: HTMLElement, cellKey: string): Promise<HTMLInputElement> => {
  const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
  await click(React, btn(div, `Cellule ${cellKey}`)!)
  await flush(React, 40)
  await key(React, wrap, { key: 'Enter' })
  await flush(React, 40)
  const ed = div.querySelector('.tl-celledit') as HTMLInputElement
  expect(ed).toBeTruthy()
  return ed
}

describe('Taol — complétion fonctions, plages au clic, validation (smoke jsdom, CDC §7.B/§7.C/§7.D)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/taol/store')
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('complétion de fonctions à la frappe : suggestion cliquable + Tab (CDC §7.B)', async () => {
    const { React, root, div, store } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement

    let ed = await editCell(React, div, 'A5')
    await React.act(async () => {
      setInput(ed, '=SOM')
    })
    await flush(React, 40)
    const sug = btn(div, 'Fonction SOMME')
    expect(sug).toBeTruthy()
    expect(btn(div, 'Fonction SOMME.SI')).toBeTruthy()
    await mousedown(React, sug!)
    await flush(React, 40)
    ed = div.querySelector('.tl-celledit') as HTMLInputElement
    expect(ed.value).toBe('=SOMME(')
    await React.act(async () => {
      setInput(ed, '=SOMME(B2:B3)')
    })
    await key(React, ed, { key: 'Enter' })
    await flush(React, 60)
    expect(btn(div, 'Cellule A5')?.textContent).toBe('27')

    ed = await editCell(React, div, 'A6')
    await React.act(async () => {
      setInput(ed, '=MOY')
    })
    await flush(React, 40)
    await key(React, ed, { key: 'Tab' })
    await flush(React, 40)
    ed = div.querySelector('.tl-celledit') as HTMLInputElement
    expect(ed.value).toBe('=MOYENNE(')
    await React.act(async () => {
      setInput(ed, '=MOYENNE(B2:B3)')
    })
    await key(React, ed, { key: 'Enter' })
    await flush(React, 60)
    expect(btn(div, 'Cellule A6')?.textContent).toBe('13.5')

    await flush(React, 550)
    const st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.A5?.f).toBe('SOMME(B2:B3)')
    expect(st.wbs[0].sheets[0].cells.A6?.v).toBe(13.5)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)

  it('saisie de plages au clic pendant l’édition d’une formule (CDC §7.C)', async () => {
    const { React, root, div } = await renderApp()

    const ed = await editCell(React, div, 'A7')
    await React.act(async () => {
      setInput(ed, '=SOMME(')
    })
    await flush(React, 40)
    await click(React, btn(div, 'Cellule B2')!)
    await flush(React, 40)
    let ed2 = div.querySelector('.tl-celledit') as HTMLInputElement
    expect(ed2.value).toBe('=SOMME(B2')
    await click(React, btn(div, 'Cellule B3')!, { shiftKey: true })
    await flush(React, 40)
    ed2 = div.querySelector('.tl-celledit') as HTMLInputElement
    expect(ed2.value).toBe('=SOMME(B2:B3')
    await React.act(async () => {
      setInput(ed2, '=SOMME(B2:B3)')
    })
    await key(React, ed2, { key: 'Enter' })
    await flush(React, 60)
    expect(btn(div, 'Cellule A7')?.textContent).toBe('27')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)

  it('validation par liste : enregistrée, bloquante, datalist d’auto-complétion (CDC §7.D)', async () => {
    const { React, root, div, store } = await renderApp()
    const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement

    await click(React, btn(div, 'Menu colonne B')!)
    await flush(React, 40)
    await click(React, btn(div, 'Validation (liste) B')!)
    await flush(React, 40)
    const ta = div.querySelector('textarea[aria-label="Validation colonne B"]') as HTMLTextAreaElement
    expect(ta).toBeTruthy()
    await React.act(async () => {
      setInput(ta, '10\n15\n20')
    })
    await click(React, btn(div, 'Enregistrer la validation')!)
    await flush(React, 60)
    await flush(React, 550)
    let st = await store.loadState()
    expect(st.wbs[0].sheets[0].validations?.[1]).toEqual(['10', '15', '20'])

    const ed = await editCell(React, div, 'B5')
    expect(ed.getAttribute('list')).toBe('taol-datalist')
    expect(div.querySelector('#taol-datalist option[value="15"]')).toBeTruthy()
    await React.act(async () => {
      setInput(ed, '99')
    })
    await key(React, ed, { key: 'Enter' })
    await flush(React, 60)
    expect(btn(div, 'Cellule B5')).toBeFalsy()
    expect(div.querySelector('.tl-celledit')).toBeTruthy()
    expect(div.querySelector('.toast')?.textContent).toContain('non autorisée')

    const ed2 = div.querySelector('.tl-celledit') as HTMLInputElement
    await React.act(async () => {
      setInput(ed2, '15')
    })
    await key(React, ed2, { key: 'Enter' })
    await flush(React, 60)
    expect(btn(div, 'Cellule B5')?.textContent).toBe('15')
    await flush(React, 550)
    st = await store.loadState()
    expect(st.wbs[0].sheets[0].cells.B5?.v).toBe(15)

    await key(React, wrap, { key: 'Escape' })
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 20000)
})
