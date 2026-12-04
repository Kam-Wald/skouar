// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

// Marge : pdf.js mocké (comme les smoke Marge existants) pour ouvrir un PDF en jsdom
vi.mock('../src/apps/marge/pdf', () => ({
  CMAPS_URL: '',
  FONTS_URL: '',
  loadDoc: async () => ({
    numPages: 3,
    destroy: async () => {},
    getOutline: async () => null,
    getPage: async (n: number) => ({
      pageNumber: n,
      getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 140 * scale, scale, rotation: 0, transform: [scale, 0, 0, -scale, 0, 140 * scale], convertToPdfPoint: (x: number, y: number) => [x, 140 * scale - y] as [number, number], convertToViewportPoint: (x: number, y: number) => [x, 140 * scale - y] as [number, number] }),
      render: () => ({ promise: Promise.resolve() }),
      getTextContent: async () => ({ items: [{ str: 'bonjour', transform: [1, 0, 0, 1, 10, 10], width: 10, height: 10 }] })
    })
  }),
  pageToPngBlob: async () => new Blob(['png'], { type: 'image/png' })
}))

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
      const self = this
      return new Promise((res, rej) => {
        const fr = new FileReader()
        fr.onload = () => res(fr.result as ArrayBuffer)
        fr.onerror = () => rej(fr.error)
        fr.readAsArrayBuffer(self)
      })
    }
  }
})

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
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

async function until(React: typeof import('react'), fn: () => boolean, ms = 3000): Promise<void> {
  await React.act(async () => {
    const t0 = Date.now()
    while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 40))
  })
}

const cmdBtn = (div: HTMLElement, label: string): HTMLElement | null => div.querySelector(`.cmdbar [aria-label="${label}"]`)
const CMD_LABELS = ['Accueil Skouar', 'Rechercher', 'Exporter', 'Aide', 'Réglages']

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
  await flush(React, 150)
  return { React, root, div }
}

describe('lot 4 — pilotes Skrid / Marge / Unvez + lanceur', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('critère 1 : le lanceur garde son interface (pas de barre commune)', async () => {
    const LauncherHome = (await import('../src/launcher/LauncherHome')).default
    const { React, root, div } = await renderWith(LauncherHome as unknown as React.ComponentType, '/')
    expect(div.querySelector('.cmdbar')).toBeNull()
    expect(div.querySelector('.launcher')).toBeTruthy()
    // le lanceur garde son propre bouton Réglages
    expect(Array.from(div.querySelectorAll('button')).some((b) => b.getAttribute('aria-label') === 'Réglages')).toBe(true)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('Skrid : 5 commandes identiques ; recherche page vs tout le livre ; exports précis ; Ctrl+F ; réglages', async () => {
    const store = await import('../src/apps/skrid/store')
    await store.clearAll()
    localStorage.setItem('skouar:skrid:mode', 'roman')
    const SkridApp = (await import('../src/apps/skrid/SkridApp')).default
    const { React, root, div } = await renderWith(SkridApp, '/app/skrid')
    try {
      // critère 1 : mêmes 5 commandes, mêmes positions
      expect(Array.from(div.querySelectorAll('.cmdbar .cmd-btn')).map((b) => b.getAttribute('aria-label'))).toEqual(CMD_LABELS)
      expect((cmdBtn(div, 'Accueil Skouar') as HTMLAnchorElement).getAttribute('href')).toBe('/')
      expect(div.querySelector('.blocs-topright button[title*="Thème"]')).toBeTruthy()

      // critère 2 : Skrid distingue page ouverte / toute l'app
      await click(React, cmdBtn(div, 'Rechercher')!)
      await flush(React)
      let panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Dans cette page')
      expect(panel.textContent).toContain('Dans tout le livre')
      const input = panel.querySelector('.cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'bonjour')
      })
      await flush(React, 250)
      // la barre de recherche de la vue Document s'est ouverte (fonction existante réutilisée)
      const findBar = div.querySelector('.skrid-find') as HTMLElement
      expect(findBar).toBeTruthy()
      const scopeSel = findBar.querySelector('select[aria-label="Étendue de la recherche"]') as HTMLSelectElement
      expect(scopeSel.value).toBe('page')
      expect((findBar.querySelector('input[aria-label="Rechercher"]') as HTMLInputElement).value).toBe('bonjour')
      // la loupe permet de choisir l'autre scope
      const radios = Array.from(panel.querySelectorAll('input[type="radio"]')) as HTMLInputElement[]
      await click(React, radios[1])
      await flush(React, 120)
      expect(scopeSel.value).toBe('book')
      // Échap ferme le panneau et rend le focus à 🔍
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)
      expect(div.querySelector('.cmdpanel')).toBeNull()
      expect(document.activeElement).toBe(cmdBtn(div, 'Rechercher'))

      // Ctrl+F ouvre la recherche de la vue courante (panneau barre + recherche Skrid)
      await key(React, window, { key: 'f', ctrlKey: true })
      await flush(React, 200)
      expect(div.querySelector('.cmdpanel')).toBeTruthy()
      expect(div.querySelector('.skrid-find')).toBeTruthy()
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)

      // critère : exports précis (page courante + livre)
      await click(React, cmdBtn(div, 'Exporter')!)
      await flush(React)
      panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Exporter la page')
      expect(panel.textContent).toContain('en PDF')
      expect(panel.textContent).toContain('Exporter tout le livre')
      expect(panel.textContent).toContain('Sauvegarde de toute la suite (ZIP)')
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)

      // ⚙️ ouvre le panneau commun (sections Cette application + Skouar)
      const setBtn = cmdBtn(div, 'Réglages') as HTMLButtonElement
      setBtn.focus()
      await click(React, setBtn)
      await flush(React)
      expect(div.querySelector('.settings-modal[role="dialog"]')).toBeTruthy()
      const tabs = Array.from(div.querySelectorAll('[role="tab"]')) as HTMLElement[]
      expect(tabs.some((t) => t.textContent?.includes('Général'))).toBe(true)
      expect(tabs.some((t) => t.textContent?.includes('Skrid'))).toBe(true)
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)
      expect(div.querySelector('.settings-modal')).toBeNull()
      expect(document.activeElement).toBe(setBtn)
    } finally {
      await React.act(async () => {
        root.unmount()
      })
      div.remove()
    }
  })

  it('Marge : 5 commandes ; recherche bibliothèque vs « Dans ce PDF » ; export « ce PDF annoté » précis ; panneau utilisable sans PDF ouvert', async () => {
    const { docsT, annotsT, pageNotesT, foldersT, addDoc, uid } = await import('../src/apps/marge/store')
    await docsT.clear()
    await annotsT.clear()
    await pageNotesT.clear()
    await foldersT.clear()
    const { PDFDocument } = await import('pdf-lib')
    const pdf = await PDFDocument.create()
    pdf.addPage([100, 100])
    const bytes = await pdf.save()
    await addDoc({ id: uid(), title: 'rapport 2026.pdf', data: new Blob([bytes], { type: 'application/pdf' }), pages: 3, updatedAt: Date.now() })

    const MargeApp = (await import('../src/apps/marge/MargeApp')).default
    const { React, root, div } = await renderWith(MargeApp, '/app/marge')
    try {
      expect(Array.from(div.querySelectorAll('.cmdbar .cmd-btn')).map((b) => b.getAttribute('aria-label'))).toEqual(CMD_LABELS)

      // bibliothèque : recherche sur les noms, sans PDF ouvert
      await click(React, cmdBtn(div, 'Rechercher')!)
      await flush(React)
      let panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Dans la bibliothèque')
      const input = panel.querySelector('.cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'rapport')
      })
      await flush(React, 120)
      const libSearch = div.querySelector('.marge-lib-search') as HTMLInputElement
      expect(libSearch.value).toBe('rapport')

      // critère 3 : panneau export utilisable quand aucun PDF n'est ouvert
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)
      await click(React, cmdBtn(div, 'Exporter')!)
      await flush(React)
      panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Aucun contenu à exporter dans cette vue')
      expect(panel.textContent).toContain('Sauvegarde de toute la suite (ZIP)')
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)

      // ouvrir le PDF → scopes « Dans ce PDF » et export précis « Exporter ce PDF annoté »
      await React.act(async () => {
        ;(div.querySelector('.marge-card') as HTMLElement).click()
      })
      await until(React, () => !!div.querySelector('.marge-search, .marge-page, .marge-doc'))
      await click(React, cmdBtn(div, 'Rechercher')!)
      await flush(React)
      panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Dans ce PDF « rapport 2026.pdf »')
      expect(panel.textContent).toContain('Dans mes annotations')
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)
      await click(React, cmdBtn(div, 'Exporter')!)
      await flush(React)
      panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Exporter ce PDF annoté')
      expect(panel.textContent).toContain('rapport 2026-annote.pdf')
      expect(panel.textContent).toContain('Télécharger le PDF original')
      // l'export JSON passe bien par le bus skouar:cmd:marge → DocSidebar
      const objSpy = vi.fn(() => 'blob:fake')
      URL.createObjectURL = objSpy as unknown as typeof URL.createObjectURL
      const jsonItem = Array.from(panel.querySelectorAll('.cmd-item')).find((b) => b.textContent?.includes('(JSON)')) as HTMLButtonElement
      await click(React, jsonItem)
      await flush(React, 120)
      expect(objSpy).toHaveBeenCalled()
      expect(div.querySelector('.cmdpanel')).toBeNull()
      expect(document.activeElement).toBe(cmdBtn(div, 'Exporter'))
    } finally {
      await React.act(async () => {
        root.unmount()
      })
      div.remove()
    }
  })

  it('Unvez : 5 commandes ; recherche de la vue courante (conversion puis mémos) ; export vide réel + sauvegarde JSON de l’app', async () => {
    const { db } = await import('../src/apps/unvez/store')
    await db.table('memos').clear()
    await db.table('folders').clear()
    const UnvezApp = (await import('../src/apps/unvez/UnvezApp')).default
    const { React, root, div } = await renderWith(UnvezApp, '/app/unvez')
    try {
      expect(Array.from(div.querySelectorAll('.cmdbar .cmd-btn')).map((b) => b.getAttribute('aria-label'))).toEqual(CMD_LABELS)

      // vue Conversion (par défaut) : la recherche de la barre pilote le champ de la vue
      await click(React, cmdBtn(div, 'Rechercher')!)
      await flush(React)
      let panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Dans la vue Conversion')
      const input = panel.querySelector('.cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input, 'km')
      })
      await flush(React, 120)
      expect(div.querySelector('.conv-results')?.textContent).toContain('km')
      expect(div.querySelector('main input[aria-label="Rechercher une unité"]')).toBeNull()

      // critère 4 : panneau export utilisable même sans rien à exporter + sauvegarde de l'app
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)
      await click(React, cmdBtn(div, 'Exporter')!)
      await flush(React)
      panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Aucun contenu à exporter dans cette vue')
      expect(panel.textContent).toContain('Exporter mes données Unvez (JSON restaurable)')
      expect(panel.textContent).toContain('.json')
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)

      // vue Mémos : la recherche de la barre pilote le champ des mémos
      const memosBtn = Array.from(div.querySelectorAll('.blocs-sidebar button')).find((b) => b.textContent?.includes('Sans dossier')) as HTMLButtonElement
      await click(React, memosBtn)
      await flush(React, 120)
      await click(React, cmdBtn(div, 'Rechercher')!)
      await flush(React)
      panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Dans les mémos affichés')
      const input2 = panel.querySelector('.cmd-input') as HTMLInputElement
      await React.act(async () => {
        setInput(input2, '4')
      })
      await flush(React, 120)
      expect((div.querySelector('input[aria-label="Rechercher dans les mémos"]') as HTMLInputElement).value).toBe('4')
      // Échap rend le focus à 🔍
      await key(React, document, { key: 'Escape' })
      await flush(React, 60)
      expect(document.activeElement).toBe(cmdBtn(div, 'Rechercher'))

      // aide de l'app + commun
      await click(React, cmdBtn(div, 'Aide')!)
      await flush(React)
      panel = div.querySelector('.cmdpanel') as HTMLElement
      expect(panel.textContent).toContain('Aide — Unvez')
      expect(panel.textContent).toContain('Calculatrice')
      expect(panel.textContent).toContain('Commun à toute la suite')
    } finally {
      await React.act(async () => {
        root.unmount()
      })
      div.remove()
    }
  })
})
