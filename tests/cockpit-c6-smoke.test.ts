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
  const store = await import('../src/apps/cockpit/store')
  await store.clearAllTables()
  await store.db.table('kv').clear()
  localStorage.clear()
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const CockpitApp = (await import('../src/apps/cockpit/CockpitApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/cockpit'] }, React.createElement(CockpitApp)))
  })
  await flush(React, 200)
  return { React, root, div, store }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const pressKey = async (React: typeof import('react'), init: KeyboardEventInit, target: HTMLElement | Document = document): Promise<void> => {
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

const openPalette = async (React: typeof import('react')): Promise<void> => {
  await pressKey(React, { key: 'k', ctrlKey: true })
  await flush(React, 60)
}

async function unmount(React: typeof import('react'), root: { unmount: () => void }, div: HTMLElement): Promise<void> {
  await React.act(async () => {
    root.unmount()
  })
  div.remove()
}

describe('Cockpit — C6 transverses (smoke jsdom, CDC §11.C/§11.D/§13.C)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/cockpit/store')
    await store.clearAllTables()
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('Ctrl+K ouvre la palette, flou « kanb » → Entrée navigue vers le Kanban ; Échap ferme', async () => {
    const { React, root, div } = await renderApp()
    await openPalette(React)
    const pal = div.querySelector('[data-pop="ck-pal"]')
    expect(pal).toBeTruthy()
    expect(pal!.textContent).toContain('Démarrer un Pomodoro')
    expect(pal!.textContent).toContain('Aller à la vue Revue')
    const input = pal!.querySelector('input[aria-label="Palette de commandes"]') as HTMLInputElement
    await React.act(async () => {
      setInput(input, 'kanb')
    })
    await flush(React, 60)
    const items = Array.from(pal!.querySelectorAll('.ck-pal-item'))
    expect(items.length).toBe(1)
    expect(items[0].textContent).toContain('Kanban')
    await pressKey(React, { key: 'Enter' }, input)
    await flush(React, 150)
    expect(div.querySelector('.ck-view-title')?.textContent).toContain('Kanban')
    expect(div.querySelector('[data-pop="ck-pal"]')).toBeFalsy()

    await openPalette(React)
    expect(div.querySelector('[data-pop="ck-pal"]')).toBeTruthy()
    await pressKey(React, { key: 'Escape' })
    await flush(React, 60)
    expect(div.querySelector('[data-pop="ck-pal"]')).toBeFalsy()
    await unmount(React, root, div)
  }, 25000)

  it('palette : « créer » ouvre la tâche rapide ; « pomodoro » démarre le minuteur 25:00 sur Aujourd’hui', async () => {
    const { React, root, div } = await renderApp()
    await openPalette(React)
    const input = div.querySelector('input[aria-label="Palette de commandes"]') as HTMLInputElement
    await React.act(async () => {
      setInput(input, 'créer')
    })
    await flush(React, 60)
    await pressKey(React, { key: 'Enter' }, input)
    await flush(React, 120)
    expect(div.querySelector('[data-pop="ck-quick"]')).toBeTruthy()
    await pressKey(React, { key: 'Escape' })
    await flush(React, 60)

    await openPalette(React)
    const input2 = div.querySelector('input[aria-label="Palette de commandes"]') as HTMLInputElement
    await React.act(async () => {
      setInput(input2, 'pomodoro')
    })
    await flush(React, 60)
    await pressKey(React, { key: 'Enter' }, input2)
    await flush(React, 400)
    expect(div.querySelector('.ck-view-title')?.textContent).toContain('Aujourd’hui')
    expect(div.querySelector('.ck-time')?.textContent).toBe('25:00')
    expect(document.title).toContain('25:00')
    await unmount(React, root, div)
  }, 25000)

  it('bruit de focus : choix persisté (kv ck:noise), déclenché avec le minuteur, sans crash hors WebAudio ; Espace arrête', async () => {
    const { React, root, div, store } = await renderApp()
    const tech = Array.from(div.querySelectorAll('.ck-tech')).find((b) => b.textContent?.includes('Pomodoro 25/5')) as HTMLButtonElement
    await click(React, tech)
    await flush(React, 300)
    const sel = div.querySelector('select[aria-label="Bruit de focus"]') as HTMLSelectElement
    expect(sel).toBeTruthy()
    await React.act(async () => {
      setSelect(sel, 'pink')
    })
    const vol = div.querySelector('input[aria-label="Volume du bruit"]') as HTMLInputElement
    await React.act(async () => {
      setInput(vol, '0.5')
    })
    await flush(React, 900)
    const n = await store.loadKV('ck:noise')
    expect(n).toEqual({ kind: 'pink', vol: 0.5 })
    expect(div.querySelector('.ck-noise .ck-hint')?.textContent).toContain('joue pendant le minuteur')
    await pressKey(React, { code: 'Space', key: ' ' })
    await flush(React, 300)
    expect(document.title).toBe('Cockpit · Skouar')
    await unmount(React, root, div)
  }, 25000)

  it('popover « ? » : les 4 raccourcis listés, plus aucune mention « prochaine sous-partie »', async () => {
    const { React, root, div } = await renderApp()
    await click(React, btn(div, 'Aide')!)
    await flush(React, 60)
    const pop = div.querySelector('[role="dialog"][aria-label="Aide — Cockpit"]')
    expect(pop).toBeTruthy()
    const text = pop!.textContent ?? ''
    for (const needle of ['N', 'Espace', 'Ctrl K', 'Échap']) {
      expect(text).toContain(needle)
    }
    expect(text).not.toContain('prochaine sous-partie')
    await unmount(React, root, div)
  }, 25000)
})
