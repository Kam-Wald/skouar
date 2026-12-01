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
  if (!(window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver) {
    ;(window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  }
  if (!(Blob.prototype as unknown as { arrayBuffer?: () => Promise<ArrayBuffer> }).arrayBuffer) {
    ;(Blob.prototype as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = function (this: Blob) {
      return new Promise((res, rej) => {
        const fr = new FileReader()
        fr.onload = () => res(fr.result as ArrayBuffer)
        fr.onerror = () => rej(fr.error)
        fr.readAsArrayBuffer(this)
      })
    }
  }
  ;(globalThis as unknown as { createImageBitmap?: unknown }).createImageBitmap = vi.fn(async () => ({ width: 800, height: 600, close() {} }))
  ;(URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn(() => 'blob:fake')
  ;(URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn()
})

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function until(React: typeof import('react'), fn: () => boolean, ms = 8000): Promise<void> {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    let ok = false
    await React.act(async () => {
      ok = fn()
    })
    if (ok) return
    await new Promise((r) => setTimeout(r, 40))
  }
  let ok = false
  await React.act(async () => {
    ok = fn()
  })
  if (!ok) throw new Error('until: état attendu introuvable')
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const key = async (React: typeof import('react'), target: HTMLElement | Window | Document, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const setInput = (el: HTMLInputElement, v: string): void => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

async function renderWith(App: React.ComponentType, path = '/app/x') {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(App)))
  })
  await flush(React, 200)
  return { React, root, div }
}

const unmount = async (React: typeof import('react'), root: import('react-dom/client').Root, div: HTMLElement): Promise<void> => {
  await React.act(async () => {
    root.unmount()
  })
  div.remove()
}

const cmdBtn = (div: HTMLElement, label: string): HTMLElement | null => div.querySelector(`.cmdbar [aria-label="${label}"]`)
const CMD_LABELS = ['Accueil Skouar', 'Rechercher', 'Exporter', 'Aide', 'Réglages']

const dropDb = (name: string): Promise<void> =>
  new Promise((res) => {
    const r = indexedDB.deleteDatabase(name)
    r.onsuccess = () => res()
    r.onerror = () => res()
    r.onblocked = () => res()
    setTimeout(() => res(), 1500)
  })

async function checkCommon(React: typeof import('react'), div: HTMLElement, appTitle: string, searchLabel: string, exportLabel: string): Promise<void> {
  // critère 1 : les 5 commandes identiques, mêmes positions
  expect(Array.from(div.querySelectorAll('.cmdbar .cmd-btn')).map((b) => b.getAttribute('aria-label'))).toEqual(CMD_LABELS)

  // 🔍 : panneau avec le scope de l'app, la frappe part dans la recherche réelle de l'app
  await click(React, cmdBtn(div, 'Rechercher')!)
  await until(React, () => !!div.querySelector('.cmdpanel'))
  let panel = div.querySelector('.cmdpanel') as HTMLElement
  expect(panel.textContent).toContain(searchLabel)
  const input = panel.querySelector('.cmd-input') as HTMLInputElement
  await React.act(async () => {
    setInput(input, 'zz-recherche')
  })
  await flush(React, 120)
  await key(React, document, { key: 'Escape' })
  await until(React, () => !div.querySelector('.cmdpanel'))
  expect(document.activeElement).toBe(cmdBtn(div, 'Rechercher'))

  // 📤 : panneau avec les possibilités réelles de l'app
  await click(React, cmdBtn(div, 'Exporter')!)
  await until(React, () => !!div.querySelector('.cmdpanel'))
  panel = div.querySelector('.cmdpanel') as HTMLElement
  expect(panel.textContent).toContain(exportLabel)
  expect(panel.textContent).toContain('Sauvegarde de toute la suite (ZIP)')
  await key(React, document, { key: 'Escape' })
  await until(React, () => !div.querySelector('.cmdpanel'))

  // ❓ : aide de l'app
  await click(React, cmdBtn(div, 'Aide')!)
  await until(React, () => !!div.querySelector('.cmdpanel'))
  panel = div.querySelector('.cmdpanel') as HTMLElement
  expect(panel.getAttribute('aria-label')).toContain(appTitle)
  expect(panel.textContent!.length).toBeGreaterThan(20)
  await key(React, document, { key: 'Escape' })
  await until(React, () => !div.querySelector('.cmdpanel'))
}

describe('lot 6 — barre commune généralisée aux 7 apps restantes', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    const dbs = await indexedDB.databases()
    for (const d of dbs) if (d.name) await dropDb(d.name)
    localStorage.clear()
  })

  it('Taol : recherche feuille/classeur, exports CSV/PDF, sauvegarde JSON classeur', async () => {
    const store = await import('../src/apps/taol/store')
    await store.createWorkbook('Démo')
    const TaolApp = (await import('../src/apps/taol/TaolApp')).default
    const { React, root, div } = await renderWith(TaolApp, '/app/taol')
    try {
      await until(React, () => !!div.querySelector('.tl-grid-wrap'))
      await checkCommon(React, div, 'Taol', 'Dans la feuille', 'Exporter la feuille')
      // la frappe est partie dans la vraie barre de recherche Taol
      await click(React, cmdBtn(div, 'Rechercher')!)
      await until(React, () => !!div.querySelector('.cmdpanel'))
      const input = div.querySelector('.cmdpanel .cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'zz-recherche')
      })
      await until(React, () => (div.querySelector('.tl-search-row input[aria-label="Rechercher"]') as HTMLInputElement | null)?.value === 'zz-recherche')
      // 2 scopes : feuille + classeur ; le 2e passe en « classeur »
      const radios = Array.from(div.querySelectorAll('.cmdpanel input[type="radio"]')) as HTMLInputElement[]
      expect(radios.length).toBe(2)
      await click(React, radios[1])
      await until(React, () => (div.querySelector('.tl-search-row select[aria-label="Portée de la recherche"]') as HTMLSelectElement | null)?.value === 'classeur')
      await key(React, document, { key: 'Escape' })
      await until(React, () => !div.querySelector('.cmdpanel'))
      // Ctrl+F dans la grille ouvre la recherche Taol (pas le panneau commun, déjà géré)
      const wrap = div.querySelector('.tl-grid-wrap') as HTMLElement
      await React.act(async () => {
        wrap.focus()
      })
      await key(React, wrap, { key: 'f', ctrlKey: true })
      await flush(React, 120)
      expect(div.querySelector('.cmdpanel')).toBeNull()
      expect(div.querySelector('.tl-search-row')).toBeTruthy()
    } finally {
      await unmount(React, root, div)
    }
  })

  it('Skeud : recherche bibliothèque par nom, sauvegarde ZIP restaurable, aide', async () => {
    const SkeudApp = (await import('../src/apps/skeud/SkeudApp')).default
    const { React, root, div } = await renderWith(SkeudApp, '/app/skeud')
    try {
      await until(React, () => !!div.querySelector('.cmdbar'))
      await checkCommon(React, div, 'Skeud', 'Dans la bibliothèque', 'ZIP restaurable')
      await click(React, cmdBtn(div, 'Rechercher')!)
      await until(React, () => !!div.querySelector('.cmdpanel'))
      const input = div.querySelector('.cmdpanel .cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'photo-zz')
      })
      await until(React, () => (div.querySelector('input[aria-label="Rechercher par nom"]') as HTMLInputElement | null)?.value === 'photo-zz')
    } finally {
      await unmount(React, root, div)
    }
  })

  it('Kod : recherche dans tout le projet (overlay gfind avec la requête), sauvegarde ZIP projet', async () => {
    const kstore = await import('../src/apps/kod/store')
    await kstore.saveProject({ id: 'p1', name: 'ProjetDémo', createdAt: Date.now() })
    const KodApp = (await import('../src/apps/kod/KodApp')).default
    const { React, root, div } = await renderWith(KodApp, '/app/kod')
    try {
      await until(React, () => !!div.querySelector('.cmdbar'))
      await checkCommon(React, div, 'Kod', 'Dans tout le projet', 'ZIP restaurable')
      await click(React, cmdBtn(div, 'Rechercher')!)
      await until(React, () => !!div.querySelector('.cmdpanel'))
      const input = div.querySelector('.cmdpanel .cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'const')
      })
      await until(React, () => {
        const ov = div.querySelector('[data-pop="kodgfind"]') as HTMLElement | null
        return !!ov && (ov.querySelector('input') as HTMLInputElement).value === 'const'
      })
    } finally {
      await unmount(React, root, div)
    }
  })

  it('Cockpit : la palette sert de recherche, sauvegarde JSON, aide', async () => {
    const CockpitApp = (await import('../src/apps/cockpit/CockpitApp')).default
    const { React, root, div } = await renderWith(CockpitApp, '/app/cockpit')
    try {
      await until(React, () => !!div.querySelector('.cmdbar'))
      await checkCommon(React, div, 'Cockpit', 'palette', 'JSON restaurable')
      await click(React, cmdBtn(div, 'Rechercher')!)
      await until(React, () => !!div.querySelector('.cmdpanel'))
      const input = div.querySelector('.cmdpanel .cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'pomodoro')
      })
      await until(React, () => {
        const pal = div.querySelector('.ck-pal') as HTMLElement | null
        return !!pal && (pal.querySelector('input') as HTMLInputElement).value === 'pomodoro' && pal.textContent!.includes('Pomodoro')
      })
      // Ctrl+F ouvre le panneau recherche (pas de gestionnaire propre Cockpit)
      await key(React, document, { key: 'Escape' })
      await until(React, () => !div.querySelector('.cmdpanel') && !div.querySelector('.ck-pal'))
      await key(React, window, { key: 'f', ctrlKey: true })
      await until(React, () => !!div.querySelector('.cmdpanel'))
    } finally {
      await unmount(React, root, div)
    }
  })

  it('Fichorama : recherche globale des fiches, sauvegarde JSON, aide', async () => {
    const FichoramaApp = (await import('../src/apps/fichorama/FichoramaApp')).default
    const { React, root, div } = await renderWith(FichoramaApp, '/app/fichorama')
    try {
      await until(React, () => !!div.querySelector('.cmdbar'))
      await checkCommon(React, div, 'Fichorama', 'Recherche globale', 'JSON restaurable')
      await click(React, cmdBtn(div, 'Rechercher')!)
      await until(React, () => !!div.querySelector('.cmdpanel'))
      const input = div.querySelector('.cmdpanel .cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'fiche-zz')
      })
      await until(React, () => (div.querySelector('input[aria-label="Recherche globale"]') as HTMLInputElement | null)?.value === 'fiche-zz')
    } finally {
      await unmount(React, root, div)
    }
  })

  it('Racine : recherche dans le journal (via bus), sauvegardes JSON avec/sans PJ, aide', async () => {
    const { saveAppSettings } = await import('../src/shared/Settings')
    saveAppSettings('racine', { onboarded: true })
    const RacineApp = (await import('../src/apps/racine/RacineApp')).default
    const { React, root, div } = await renderWith(RacineApp, '/app/racine')
    try {
      await until(React, () => !!div.querySelector('.cmdbar'))
      await checkCommon(React, div, 'Racine', 'Dans le journal', 'avec pièces jointes')
      await click(React, cmdBtn(div, 'Rechercher')!)
      await until(React, () => !!div.querySelector('.cmdpanel'))
      const input = div.querySelector('.cmdpanel .cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'note-zz')
      })
      await until(React, () => (div.querySelector('input[aria-label="Rechercher dans les notes"]') as HTMLInputElement | null)?.value === 'note-zz')
      // le panneau export liste les 2 variantes de sauvegarde
      await key(React, document, { key: 'Escape' })
      await click(React, cmdBtn(div, 'Exporter')!)
      await until(React, () => !!div.querySelector('.cmdpanel'))
      const panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('sans les pièces jointes')
    } finally {
      await unmount(React, root, div)
    }
  })

  it('Suricate : recherche dans tout l’historique, sauvegarde JSON, aide', async () => {
    const SuricateApp = (await import('../src/apps/suricate/SuricateApp')).default
    const { React, root, div } = await renderWith(SuricateApp, '/app/suricate')
    try {
      await until(React, () => !!div.querySelector('.cmdbar'))
      await checkCommon(React, div, 'Suricate', 'Dans tout l’historique', 'JSON restaurable')
      await click(React, cmdBtn(div, 'Rechercher')!)
      await until(React, () => !!div.querySelector('.cmdpanel'))
      const input = div.querySelector('.cmdpanel .cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'croquettes')
      })
      await until(React, () => (div.querySelector('input[aria-label="Rechercher dans tout l’historique"]') as HTMLInputElement | null)?.value === 'croquettes')
      // Ctrl+F ouvre le panneau commun (Suricate n'a pas de gestionnaire Ctrl+F propre)
      await key(React, document, { key: 'Escape' })
      await until(React, () => !div.querySelector('.cmdpanel'))
      await key(React, window, { key: 'f', ctrlKey: true })
      await until(React, () => !!div.querySelector('.cmdpanel'))
    } finally {
      await unmount(React, root, div)
    }
  })
})
