// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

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
      getTextContent: async () => ({ items: [{ str: 'page', transform: [1, 0, 0, 1, 10, 10], width: 10, height: 10 }] })
    })
  }),
  pageToPngBlob: async () => new Blob(['png'], { type: 'image/png' })
}))

class FakeIO {
  static instances: FakeIO[] = []
  cb: (entries: unknown[]) => void
  observed = new Set<Element>()
  constructor(cb: (entries: unknown[]) => void) {
    this.cb = cb
    FakeIO.instances.push(this)
  }
  observe(el: Element): void {
    this.observed.add(el)
  }
  unobserve(el: Element): void {
    this.observed.delete(el)
  }
  disconnect(): void {
    this.observed.clear()
  }
}

const scrollSpy = vi.fn()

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
  ;(window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeIO
  ;(globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeIO
  ;(Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView = scrollSpy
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

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function until(React: typeof import('react'), fn: () => boolean, ms = 5000): Promise<void> {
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

async function seedDoc(title: string, pages: number, lastPage?: number): Promise<string> {
  const { PDFDocument } = await import('pdf-lib')
  const store = await import('../src/apps/marge/store')
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) d.addPage([100, 100])
  const bytes = await d.save()
  const id = store.uid()
  await store.addDoc({ id, title, data: new Blob([bytes], { type: 'application/pdf' }), pages, updatedAt: Date.now(), ...(lastPage ? { lastPage } : {}) })
  return id
}

const firePagesIO = (entries: { p: number; ratio: number; top: number }[]): void => {
  for (const inst of FakeIO.instances) {
    const targets = Array.from(inst.observed).filter((el) => (el as HTMLElement).dataset?.page)
    if (!targets.length) continue
    const list = entries.map((e) => ({
      isIntersecting: true,
      intersectionRatio: e.ratio,
      boundingClientRect: { top: e.top, bottom: e.top + 100, left: 0, right: 100, width: 100, height: 100, x: 0, y: e.top, toJSON: () => ({}) },
      target: targets.find((t) => Number((t as HTMLElement).dataset.page) === e.p) ?? targets[0]
    }))
    inst.cb(list)
  }
}

describe('Point 3 — Marge : la page mémorisée reste stable (miniature 2, prefetch voisin)', () => {
  beforeEach(async () => {
    localStorage.clear()
    FakeIO.instances = []
    scrollSpy.mockClear()
    const store = await import('../src/apps/marge/store')
    await store.docsT.clear()
    await store.db.table('kv').clear()
    await store.db.table('annots').clear()
    await store.db.table('pageNotes').clear()
    await store.db.table('folders').clear()
  })

  it('PDF 3 pages ouvert page 3 : clic miniature 2 → champ page reste 2 même si l’IO signale ensuite la page 3 (prefetch voisin)', async () => {
    const id = await seedDoc('rapport.pdf', 3, 3)
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const MargeApp = (await import('../src/apps/marge/MargeApp')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    try {
      await React.act(async () => {
        root.render(React.createElement(MemoryRouter, { initialEntries: [`/app/marge?doc=${id}`] }, React.createElement(MargeApp)))
      })
      await until(React, () => !!div.querySelector('.marge-page-in'))
      const pageIn = div.querySelector('.marge-page-in') as HTMLInputElement
      expect(pageIn.value).toBe('3')
      expect(div.querySelectorAll('.marge-page').length).toBe(3)

      const thumbs = Array.from(div.querySelectorAll('.marge-thumb')) as HTMLElement[]
      expect(thumbs.length).toBe(3)
      await React.act(async () => {
        thumbs[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      })
      await until(React, () => (div.querySelector('.marge-page-in') as HTMLInputElement).value === '2')

      await flush(React, 250)
      const page2El = div.querySelector('.marge-page[data-page="2"]') as HTMLElement
      expect(page2El).toBeTruthy()
      expect(scrollSpy.mock.instances).toContain(page2El)

      firePagesIO([
        { p: 1, ratio: 0.05, top: -900 },
        { p: 2, ratio: 0.85, top: 10 },
        { p: 3, ratio: 0.2, top: 620 }
      ])
      await flush(React, 150)
      expect((div.querySelector('.marge-page-in') as HTMLInputElement).value).toBe('2')

      firePagesIO([
        { p: 2, ratio: 0.05, top: -820 },
        { p: 3, ratio: 0.9, top: 5 }
      ])
      await flush(React, 150)
      expect((div.querySelector('.marge-page-in') as HTMLInputElement).value).toBe('3')
    } finally {
      await React.act(async () => {
        root.unmount()
      })
      div.remove()
    }
  })
})
