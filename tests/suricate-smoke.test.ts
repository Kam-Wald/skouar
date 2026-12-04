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

const settle = async (React: typeof import('react')): Promise<void> => {
  await flush(React, 350)
  await flush(React, 700)
}

async function renderApp(seedAnimal = false) {
  const store = await import('../src/apps/suricate/store')
  await store.clearAll()
  localStorage.clear()
  if (seedAnimal) {
    await store.seedIfEmpty()
    await store.put<store.SrAnimal>('animals', { id: 'a1', name: 'Moustique', species: 'chat', refWeight: 4.2, createdAt: 1 })
  }
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const SuricateApp = (await import('../src/apps/suricate/SuricateApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/suricate'] }, React.createElement(SuricateApp)))
  })
  await flush(React, 300)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  const go = async (label: string): Promise<void> => {
    await React.act(async () => {
      btn(label)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(React, 200)
  }
  return { React, root, div, store, btn, go }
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

const readBlobText = (b: Blob): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result ?? ''))
    r.onerror = () => rej(r.error)
    r.readAsText(b, 'UTF-8')
  })

describe('Suricate — SU1 coquille (smoke jsdom, CDC §1/§4/§12.E)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/suricate/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('coquille : 6 vues, sidebar (compagnons, rappels, export/import, ?), état vide guidé, nom depuis le registry', async () => {
    const { React, root, div, store, btn, go } = await renderApp()
    expect(div.textContent).toContain('Suricate')
    for (const v of ['Aujourd’hui', 'Animaux', 'Suivi', 'Santé', 'Alimentation', 'Soigneurs & garde']) {
      await go(`Vue ${v}`)
      expect(div.querySelector('.sr-view-title')!.textContent).toContain(v)
    }
    await go('Vue Aujourd’hui')
    expect(div.querySelector('.sr-empty')!.textContent).toContain('premier compagnon')
    expect(btn('Exporter les données (JSON)')).toBeTruthy()
    expect(btn('Importer un fichier JSON')).toBeTruthy()
    await click(React, btn('Aide')!)
    await flush(React, 200)
    expect(div.querySelector('[role="dialog"][aria-label="Aide — Suricate"]')!.textContent).toContain('N')
    await React.act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await flush(React, 150)
    expect(div.querySelector('[role="dialog"][aria-label="Aide — Suricate"]')).toBeFalsy()
    await click(React, btn('Action rapide (+)')!)
    await flush(React, 200)
    expect(div.querySelector('.sr-quick')).toBeTruthy()
    expect(div.querySelectorAll('.sr-quick .sr-btn').length).toBe(4)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    await store.clearAll()
  }, 25000)

  it('N = note rapide persistée (journal), bouton + → popover 4 actions', async () => {
    const { React, root, div, store, btn } = await renderApp(true)
    expect(div.textContent).toContain('Moustique')
    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }))
    })
    await flush(React, 250)
    const inp = div.querySelector('input[aria-label="Texte de la note"]') as HTMLInputElement
    expect(inp).toBeTruthy()
    await React.act(async () => {
      setInput(inp, 'Il a vomi ce matin, à surveiller')
    })
    await click(React, btn('Enregistrer la note')!)
    await settle(React)
    const js = await store.listAll<store.SrJournal>('journals')
    expect(js.length).toBe(1)
    expect(js[0].animalId).toBe('a1')
    expect(js[0].text).toContain('vomi')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    await store.clearAll()
  }, 25000)

  it('export JSON capturé (app=skouar-suricate) ; import invalide refusé sans rien détruire ; import valide = remplacement total + export de sécurité + snapshot preImport', async () => {
    const { React, root, div, store, btn } = await renderApp(true)
    const captured: Blob[] = []
    ;(URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => {
      captured.push(b)
      return `blob:t${captured.length}`
    }
    ;(URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => {}

    await click(React, btn('Exporter les données (JSON)')!)
    await settle(React)
    expect(captured.length).toBe(1)
    const exp = JSON.parse(await readBlobText(captured[0]))
    expect(exp.app).toBe('skouar-suricate')
    expect(exp.tables.animals.length).toBe(1)
    expect(exp.tables.alerts.length).toBeGreaterThanOrEqual(8)

    const inp = div.querySelector('input[aria-label="Fichier de sauvegarde JSON à importer"]') as HTMLInputElement
    const bad = new File(['{"app":"autre"}'], 'bad.json', { type: 'application/json' })
    await React.act(async () => {
      Object.defineProperty(inp, 'files', { value: [bad], configurable: true })
      inp.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle(React)
    expect((await store.listAll<store.SrAnimal>('animals')).length).toBe(1)
    expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(false)
    expect(captured.length).toBe(1)

    const other = JSON.parse(await readBlobText(captured[0]))
    other.tables.animals = [{ id: 'a9', name: 'Rex', species: 'chien', createdAt: 9 }]
    const good = new File([JSON.stringify(other)], 'save.json', { type: 'application/json' })
    await React.act(async () => {
      Object.defineProperty(inp, 'files', { value: [good], configurable: true })
      inp.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle(React)
    const animals = await store.listAll<store.SrAnimal>('animals')
    expect(animals.length).toBe(1)
    expect(animals[0].name).toBe('Rex')
    expect(captured.length).toBe(2)
    expect(captured[1] && JSON.parse(await readBlobText(captured[1])).tables.animals[0].name).toBe('Moustique')
    expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(true)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    await store.clearAll()
  }, 30000)
})
