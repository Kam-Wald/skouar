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
  matchRect: () => [0, 0, 10, 10] as [number, number, number, number],
  pageToPngBlob: async (_buf: ArrayBuffer, p: number) => new Blob([`png-page-${p}`], { type: 'image/png' })
}))

const downloads: string[] = []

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
  ;(URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = () => 'blob:mock'
  ;(URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    downloads.push(this.download ?? '')
  }
})

beforeEach(async () => {
  localStorage.clear()
  downloads.length = 0
  const { docsT, annotsT, pageNotesT, foldersT, signaturesT } = await import('../src/apps/marge/store')
  await docsT.clear()
  await annotsT.clear()
  await pageNotesT.clear()
  await foldersT.clear()
  await signaturesT.clear()
})

const setVal = (el: HTMLInputElement, v: string): void => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const setSelect = (sel: HTMLSelectElement, v: string): void => {
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!.call(sel, v)
  sel.dispatchEvent(new Event('change', { bubbles: true }))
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

const settle = async (React: any, ms = 200): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function seedDocs() {
  const { PDFDocument } = await import('pdf-lib')
  const { addDoc, uid } = await import('../src/apps/marge/store')
  const mk = async (title: string, n: number) => {
    const d = await PDFDocument.create()
    for (let i = 0; i < n; i++) d.addPage([200, 300])
    const bytes = await d.save()
    await addDoc({ id: uid(), title, data: new Blob([bytes], { type: 'application/pdf' }), pages: n, updatedAt: Date.now() })
  }
  await mk('a.pdf', 4)
  await mk('b.pdf', 3)
}

const btnByText = (div: HTMLElement, txt: string): HTMLButtonElement =>
  Array.from(div.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(txt)) as HTMLButtonElement

const cardOf = (div: HTMLElement, title: string) =>
  Array.from(div.querySelectorAll('.marge-card')).find((c) => c.textContent?.includes(title)) as HTMLElement

import { inflateSync } from 'node:zlib'
import { PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'

async function pageContent(bytes: ArrayBuffer, n: number): Promise<string> {
  const doc = await PDFDocument.load(bytes)
  const page = doc.getPages()[n - 1]
  const c = page.node.Contents()
  if (!c) return ''
  const refs = c instanceof PDFArray ? c.asArray() : [c]
  let out = ''
  for (const r of refs) {
    const s = doc.context.lookup(r)
    if (s instanceof PDFRawStream) {
      const raw = s.getContents()
      const filter = s.dict.get(PDFName.of('Filter'))
      out += filter && String(filter) === '/FlateDecode' ? inflateSync(raw).toString('latin1') : Buffer.from(raw).toString('latin1')
    }
  }
  return out
}

const hexLabel = (s: string): string => `<${Buffer.from(s, 'latin1').toString('hex')}>`

describe('Marge S10b — PNG, numérotation, comparaison (smoke jsdom)', () => {
  it('10.F : export PNG de la page courante (visionneuse) et par vignette (panneau pages)', async () => {
    await seedDocs()
    const { React, root, div } = await renderApp()
    try {
      await until(React, () => div.querySelectorAll('.marge-card').length === 2)
      await React.act(async () => {
        cardOf(div, 'a.pdf').click()
      })
      await until(React, () => div.querySelectorAll('.marge-page').length === 5)

      // page courante (1) → a-p1.png
      await React.act(async () => {
        ;(div.querySelector('.marge-reader-toolbar .content-export-trigger') as HTMLButtonElement).click()
      })
      await React.act(async () => { btnByText(div, 'Exporter la page 1 en PNG').click() })
      await until(React, () => downloads.includes('a-p1.png'))

      // page 2 via le champ de navigation → a-p2.png
      await React.act(async () => {
        setVal(div.querySelector('.marge-page-in') as HTMLInputElement, '2')
      })
      await React.act(async () => {
        ;(div.querySelector('.marge-reader-toolbar .content-export-trigger') as HTMLButtonElement).click()
      })
      await React.act(async () => { btnByText(div, 'Exporter la page 2 en PNG').click() })
      await until(React, () => downloads.includes('a-p2.png'))

      // panneau pages : ⬇ sur la vignette p.3 → a-p3.png
      await React.act(async () => {
        ;(Array.from(div.querySelectorAll('button')).find((b) => (b.title ?? '').includes('Gérer les pages')) as HTMLButtonElement).click()
      })
      await until(React, () => !!div.querySelector('.marge-pm'))
      const t3 = Array.from(div.querySelectorAll('.marge-pm-thumb')).find((t) => t.querySelector('.marge-pm-orig')?.textContent === 'p.3') as HTMLElement
      await React.act(async () => {
        ;(t3.querySelector('.marge-pm-png') as HTMLButtonElement).click()
      })
      await until(React, () => downloads.includes('a-p3.png'))
    } finally {
      root.unmount()
      div.remove()
    }
  })

  it('10.G : numérotation (départ 5, bas centré) → nouveau document avec 5/6/7/8 lisibles dans le texte', async () => {
    await seedDocs()
    const { React, root, div } = await renderApp()
    try {
      const { listDocs } = await import('../src/apps/marge/store')
      await until(React, () => div.querySelectorAll('.marge-card').length === 2)
      await React.act(async () => {
        cardOf(div, 'a.pdf').click()
      })
      await until(React, () => !!div.querySelector('.marge-reader-toolbar'))
      await React.act(async () => { btnByText(div, 'Organiser les pages').click() })
      await until(React, () => !!div.querySelector('.marge-pm'))
      await React.act(async () => {
        setVal(div.querySelector('.marge-pm-numstart') as HTMLInputElement, '5')
        setSelect(div.querySelector('.marge-pm-numpos') as HTMLSelectElement, 'bc')
      })
      await React.act(async () => {
        btnByText(div, 'Numéroter').click()
      })
      await until(React, () => !div.querySelector('.marge-pm'))
      await settle(React)
      const num = (await listDocs()).find((d) => d.title.includes('-numerote'))!
      expect(num.pages).toBe(4)
      expect(await pageContent(await num.data.arrayBuffer(), 1)).toContain(hexLabel('5'))
      expect(await pageContent(await num.data.arrayBuffer(), 4)).toContain(hexLabel('8'))
      // l'original n'a pas de numéros
      const a = (await listDocs()).find((d) => d.title === 'a.pdf')!
      expect(Buffer.from(await a.data.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
      expect(await pageContent(await a.data.arrayBuffer(), 1)).not.toContain(hexLabel('5'))
    } finally {
      root.unmount()
      div.remove()
    }
  })

  it('10.H : comparaison côte à côte — 2 documents, zoom commun, navigation clavier synchronisée', async () => {
    await seedDocs()
    const { React, root, div } = await renderApp()
    try {
      await until(React, () => div.querySelectorAll('.marge-card').length === 2)
      // cocher les 2 documents puis ⚖ Comparer
      await React.act(async () => {
        ;(cardOf(div, 'a.pdf').querySelector('.marge-card-check') as HTMLInputElement).click()
        ;(cardOf(div, 'b.pdf').querySelector('.marge-card-check') as HTMLInputElement).click()
      })
      await React.act(async () => {
        btnByText(div, 'Comparer').click()
      })
      await until(React, () => !!div.querySelector('.marge-cmp'))
      const sides = () => Array.from(div.querySelectorAll('.marge-cmp-side')) as HTMLElement[]
      expect(sides().length).toBe(2)
      await until(React, () => sides()[0].querySelectorAll('.marge-page').length === 5 && sides()[1].querySelectorAll('.marge-page').length === 5)
      const titles = () => Array.from(div.querySelectorAll('.marge-cmp-title')).map((t) => t.textContent)
      expect(titles().join('|')).toContain('p.1/5')

      // zoom commun à 200 % → les deux côtés re-rendent à l'échelle 2 (canvas 200 px de large)
      await React.act(async () => {
        setSelect(div.querySelector('.marge-cmp-zoom') as HTMLSelectElement, '2')
      })
      await until(React, () => {
        const c0 = sides()[0].querySelector('.marge-cv') as HTMLCanvasElement
        const c1 = sides()[1].querySelector('.marge-cv') as HTMLCanvasElement
        return !!c0 && !!c1 && c0.width === 200 && c1.width === 200
      })

      // flèche droite → les deux côtés avancent à la page 2
      await React.act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
      })
      await until(React, () => titles().every((t) => t?.includes('p.2/5')))
    } finally {
      root.unmount()
      div.remove()
    }
  })
})
