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
  pageToPngBlob: async () => new Blob(['png'], { type: 'image/png' })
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
  ;(URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:mock'
  ;(URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {}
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

describe('Marge S11 — fiche de lecture (smoke jsdom)', () => {
  it('bouton « 📖 fiche de lecture » → télécharge le .md (contenu vérifié en logique pure)', async () => {
    const { PDFDocument } = await import('pdf-lib')
    const d = await PDFDocument.create()
    d.addPage([100, 100])
    const bytes = await d.save()
    const { addDoc, putAnnot, putPageNote, uid } = await import('../src/apps/marge/store')
    const docId = uid()
    await addDoc({ id: docId, title: 'rapport.pdf', data: new Blob([bytes], { type: 'application/pdf' }), pages: 5, updatedAt: Date.now() })
    await putAnnot({ id: uid(), docId, page: 2, type: 'hl', rects: [[10, 90, 50, 12]], color: '#ffd54a', at: 1 })
    await putAnnot({ id: uid(), docId, page: 1, type: 'text', x: 5, y: 5, color: '#000', text: 'Idée clé', at: 2 })
    await putPageNote({ id: uid(), docId, page: 2, text: 'page à relire', at: 3 })

    const { React, root, div } = await renderApp()
    try {
      await React.act(async () => {
        ;(div.querySelector('.marge-card') as HTMLElement).click()
      })
      await until(React, () => div.querySelectorAll('.marge-page').length === 5)
      await until(React, () => div.querySelectorAll('.marge-annot-row').length === 3)
      await React.act(async () => { div.querySelector<HTMLButtonElement>('.marge-reader-toolbar .content-export-trigger')!.click() })
      await React.act(async () => {
        ;(Array.from(div.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes('fiche de lecture')) as HTMLButtonElement).click()
      })
      await until(React, () => downloads.includes('rapport-fiche-de-lecture.md'))
    } finally {
      root.unmount()
      div.remove()
    }
  })
})
