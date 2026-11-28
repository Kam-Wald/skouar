// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

vi.mock('../src/apps/marge/pdf', () => ({
  CMAPS_URL: '',
  FONTS_URL: '',
  loadDoc: async () => ({
    numPages: 5,
    destroy: async () => {},
    getOutline: async () => null,
    getPage: async (n: number) => ({
      pageNumber: n,
      getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => {
        const w = 100 * scale
        const h = 140 * scale
        const vp = rotation % 180 !== 0 ? { width: h, height: w, scale, rotation } : { width: w, height: h, scale, rotation }
        return {
          ...vp,
          transform: [scale, 0, 0, -scale, 0, h],
          convertToPdfPoint: (x: number, y: number) => [x, h - y] as [number, number],
          convertToViewportPoint: (x: number, y: number) => [x, h - y] as [number, number]
        }
      },
      render: () => ({ promise: Promise.resolve() }),
      streamTextContent: () => ({}),
      getTextContent: async () => ({ items: [] })
    })
  }),
  renderTextLayer: async () => {},
  matchRect: () => [0, 0, 10, 10] as [number, number, number, number]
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
  if (!(window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver) {
    ;(window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(Blob.prototype as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = function (this: Blob) {
    const self = this
    return new Promise((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(fr.result as ArrayBuffer)
      fr.onerror = () => rej(fr.error)
      fr.readAsArrayBuffer(self)
    })
  }
})

beforeEach(async () => {
  localStorage.clear()
  const { docsT, annotsT, pageNotesT, foldersT, signaturesT } = await import('../src/apps/marge/store')
  await docsT.clear()
  await annotsT.clear()
  await pageNotesT.clear()
  await foldersT.clear()
  await signaturesT.clear()
})

const setVal = (el: HTMLInputElement | HTMLTextAreaElement, v: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

async function renderApp() {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const MargeApp = (await import('../src/apps/marge/MargeApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, null, React.createElement(MargeApp)))
  })
  return { React, root, div }
}

async function until(React: any, fn: () => boolean, ms = 4000): Promise<void> {
  await React.act(async () => {
    const t0 = Date.now()
    while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 40))
  })
}

async function seedDoc(withForm: boolean) {
  const { PDFDocument } = await import('pdf-lib')
  const d = await PDFDocument.create()
  const page = d.addPage([300, 300])
  if (withForm) {
    const form = d.getForm()
    form.createTextField('nom').addToPage(page, { x: 20, y: 250, width: 150, height: 18 })
    form.createCheckBox('ok').addToPage(page, { x: 20, y: 210, width: 14, height: 14 })
    const dd = form.createDropdown('choix')
    dd.addOptions(['a', 'b'])
    dd.addToPage(page, { x: 20, y: 170, width: 120, height: 18 })
  }
  const bytes = await d.save()
  const { addDoc, uid } = await import('../src/apps/marge/store')
  await addDoc({ id: uid(), title: 'form.pdf', data: new Blob([bytes], { type: 'application/pdf' }), pages: 5, updatedAt: Date.now() })
}

async function openFirstDoc(React: any, div: HTMLElement) {
  await React.act(async () => {
    ;(div.querySelector('.marge-card') as HTMLElement).click()
  })
  await until(React, () => div.querySelectorAll('.marge-page').length === 5)
}

async function formValues(): Promise<{ nom: string; ok: boolean; choix: string[] }> {
  const { PDFDocument } = await import('pdf-lib')
  const { listDocs } = await import('../src/apps/marge/store')
  const d = (await listDocs())[0]
  const pd = await PDFDocument.load(await d.data.arrayBuffer())
  const form = pd.getForm()
  return {
    nom: (form.getField('nom') as unknown as { getText(): string | undefined }).getText() ?? '',
    ok: (form.getField('ok') as unknown as { isChecked(): boolean }).isChecked(),
    choix: (form.getField('choix') as unknown as { getSelected(): string[] }).getSelected()
  }
}

const setSelect = (sel: HTMLSelectElement, v: string): void => {
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!.call(sel, v)
  sel.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('Marge S9 — formulaires PDF AcroForm (smoke jsdom)', () => {
  it('détection des champs, remplissage, enregistrement dans le PDF (vérifié en relisant le fichier), annulation via le toast', async () => {
    await seedDoc(true)
    const { React, root, div } = await renderApp()
    try {
      await openFirstDoc(React, div)

      // 1. les 3 champs sont détectés et listés
      await until(React, () => div.querySelectorAll('.marge-form-row').length === 3)
      const rows = () => Array.from(div.querySelectorAll('.marge-form-row')) as HTMLElement[]
      expect(rows()[0].textContent).toContain('nom')
      expect(rows()[1].textContent).toContain('ok')
      expect(rows()[2].textContent).toContain('choix')

      // 2. remplissage : texte avec accents, case cochée, liste choisie
      await React.act(async () => {
        setVal(rows()[0].querySelector('input.db-input') as HTMLInputElement, 'Camille éà')
      })
      await React.act(async () => {
        ;(rows()[1].querySelector('input[type="checkbox"]') as HTMLInputElement).click()
      })
      await React.act(async () => {
        setSelect(rows()[2].querySelector('select') as HTMLSelectElement, 'b')
      })

      // 3. enregistrer dans le PDF → toast + valeurs persistées dans le fichier
      await React.act(async () => {
        ;(Array.from(div.querySelectorAll('.marge-form button')).find((b) => b.textContent?.includes('Enregistrer dans le PDF')) as HTMLButtonElement).click()
      })
      await until(React, () => !!div.querySelector('.toast'))
      await until(React, async () => false, 10)
      const v1 = await formValues()
      expect(v1.nom).toBe('Camille éà')
      expect(v1.ok).toBe(true)
      expect(v1.choix).toEqual(['b'])

      // 4. Annuler depuis le toast → l'ancien PDF est restauré
      await React.act(async () => {
        ;(div.querySelector('.toast button') as HTMLButtonElement).click()
      })
      await until(React, () => !div.querySelector('.toast'))
      const v0 = await formValues()
      expect(v0.nom).toBe('')
      expect(v0.ok).toBe(false)
      expect(v0.choix).toEqual([])
    } finally {
      root.unmount()
      div.remove()
    }
  })

  it('PDF sans champs de formulaire → indice « outil Texte » (CDC 9.C)', async () => {
    await seedDoc(false)
    const { React, root, div } = await renderApp()
    try {
      await openFirstDoc(React, div)
      await until(React, () => !!div.querySelector('.marge-form-empty'))
      expect(div.querySelector('.marge-form-empty')?.textContent).toContain('outil Texte')
      expect(div.querySelectorAll('.marge-form-row').length).toBe(0)
    } finally {
      root.unmount()
      div.remove()
    }
  })
})
