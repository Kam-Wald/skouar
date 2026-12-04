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
  const mk = async (title: string, widths: number[]) => {
    const d = await PDFDocument.create()
    for (const w of widths) d.addPage([w, 100])
    const bytes = await d.save()
    await addDoc({ id: uid(), title, data: new Blob([bytes], { type: 'application/pdf' }), pages: widths.length, updatedAt: Date.now() })
  }
  await mk('a.pdf', [100, 200, 300, 400])
  await mk('b.pdf', [50, 60, 70])
}

const btnByText = (div: HTMLElement, txt: string): HTMLButtonElement =>
  Array.from(div.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(txt)) as HTMLButtonElement

async function docWidths(titlePart: string): Promise<number[]> {
  const { PDFDocument } = await import('pdf-lib')
  const { listDocs } = await import('../src/apps/marge/store')
  const d = (await listDocs()).find((x) => x.title.includes(titlePart))!
  const pd = await PDFDocument.load(await d.data.arrayBuffer())
  return pd.getPages().map((p) => p.getSize().width)
}

async function openPagesMgrFromCard(React: any, div: HTMLElement, title: string) {
  await React.act(async () => {
    const card = Array.from(div.querySelectorAll('.marge-card')).find((c) => c.textContent?.includes(title)) as HTMLElement
    card?.click()
  })
  await until(React, () => !!div.querySelector('.marge-reader-toolbar'))
  await React.act(async () => { btnByText(div, 'Organiser les pages').click() })
  await until(React, () => !!div.querySelector('.marge-pm'))
}

const thumbs = (div: HTMLElement) => Array.from(div.querySelectorAll('.marge-pm-thumb')) as HTMLElement[]

describe('Marge S10 — gestion des pages (smoke jsdom)', () => {
  it('extraction « 1-2 » + annulation, réorg par glisser-déposer, suppression de page — chaque action crée un nouveau document', async () => {
    await seedDocs()
    const { React, root, div } = await renderApp()
    try {
      const { listDocs } = await import('../src/apps/marge/store')
      await until(React, () => div.querySelectorAll('.marge-card').length === 2)

      // 1. extraction depuis la carte (bibliothèque) : « 1-2 » → nouveau doc de 2 pages
      await openPagesMgrFromCard(React, div, 'a.pdf')
      expect(thumbs(div).length).toBe(4)
      await React.act(async () => {
        setVal(div.querySelector('.marge-pm-ranges') as HTMLInputElement, '1-2')
      })
      await React.act(async () => {
        btnByText(div, 'Extraire').click()
      })
      await until(React, () => !div.querySelector('.marge-pm'))
      await settle(React)
      expect((await listDocs()).length).toBe(3)
      expect((await listDocs()).find((d) => d.title.includes('-p1-2'))?.pages).toBe(2)
      expect(await docWidths('-p1-2')).toEqual([100, 200])

      // 2. Annuler → le document produit est supprimé, l'original intact
      await React.act(async () => {
        ;(div.querySelector('.toast button') as HTMLButtonElement).click()
      })
      await until(React, () => !div.querySelector('.toast') && !!div.querySelector('.marge-reader-toolbar'))
      await settle(React)
      expect((await listDocs()).length).toBe(2)

      // 3. réorg par drag : page 3 en première position → Appliquer → nouveau doc [300,100,200,400]
      await openPagesMgrFromCard(React, div, 'a.pdf')
      await React.act(async () => {
        thumbs(div)[2].dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }))
      })
      await React.act(async () => {
        thumbs(div)[0].dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
      })
      await until(React, () => thumbs(div)[0].querySelector('.marge-pm-orig')?.textContent === 'p.3')
      await React.act(async () => {
        btnByText(div, 'Appliquer').click()
      })
      await until(React, () => !div.querySelector('.marge-pm'))
      await settle(React)
      const reorg = (await listDocs()).filter((d) => d.title.includes('-pages'))[0]
      expect(reorg.pages).toBe(4)
      expect(await docWidths(reorg.title)).toEqual([300, 100, 200, 400])

      // 4. suppression : retirer p.2 → Appliquer → 3 pages [100, 300, 400]
      await openPagesMgrFromCard(React, div, 'a.pdf')
      const idxP2 = thumbs(div).findIndex((t) => t.querySelector('.marge-pm-orig')?.textContent === 'p.2')
      await React.act(async () => {
        ;(thumbs(div)[idxP2].querySelector('.marge-pm-del') as HTMLButtonElement).click()
      })
      await React.act(async () => {
        btnByText(div, 'Appliquer').click()
      })
      await until(React, () => !div.querySelector('.marge-pm'))
      await settle(React)
      const docs = await listDocs()
      const last = docs.filter((d) => d.title.includes('-pages'))[0]
      expect(last.pages).toBe(3)
      expect(await docWidths(last.title)).toEqual([100, 300, 400])
      expect(docs.find((d) => d.title === 'a.pdf')?.pages).toBe(4)
    } finally {
      root.unmount()
      div.remove()
    }
  })

  it('page blanche, insertion des pages d’un autre document, rotation définitive +90° — depuis la visionneuse', async () => {
    await seedDocs()
    const { React, root, div } = await renderApp()
    try {
      const { listDocs } = await import('../src/apps/marge/store')
      await until(React, () => div.querySelectorAll('.marge-card').length === 2)
      const bId = (await listDocs()).find((d) => d.title === 'b.pdf')!.id

      // ouvrir a.pdf dans la visionneuse, puis ouvrir le gestionnaire depuis la sidebar
      await React.act(async () => {
        ;(Array.from(div.querySelectorAll('.marge-card')).find((c) => c.textContent?.includes('a.pdf')) as HTMLElement).click()
      })
      await until(React, () => div.querySelectorAll('.marge-page').length === 5)
      await React.act(async () => {
        ;(Array.from(div.querySelectorAll('button')).find((b) => (b.title ?? '').includes('Gérer les pages')) as HTMLButtonElement).click()
      })
      await until(React, () => !!div.querySelector('.marge-pm'))

      // 1. page blanche après la page 1 → 5 pages, page 2 en 595×842
      await React.act(async () => {
        setVal(div.querySelector('.marge-pm-blank-after') as HTMLInputElement, '1')
      })
      await React.act(async () => {
        btnByText(div, 'Page blanche').click()
      })
      await until(React, () => !div.querySelector('.marge-pm'))
      await settle(React)
      const blanks = (await listDocs()).filter((d) => d.title.includes('-blanche'))
      expect(blanks.length).toBe(1)
      expect(blanks[0].pages).toBe(5)
      const bw = await docWidths('-blanche')
      expect(bw[0]).toBe(100)
      expect(bw[1]).toBe(595)
      expect(bw.slice(2)).toEqual([200, 300, 400])

      // 2. insérer les pages 2-3 de b.pdf après la page 1 → 6 pages [100, 60, 70, 200, 300, 400]
      await React.act(async () => {
        ;(Array.from(div.querySelectorAll('button')).find((b) => (b.title ?? '').includes('Gérer les pages')) as HTMLButtonElement).click()
      })
      await until(React, () => !!div.querySelector('.marge-pm'))
      await React.act(async () => {
        setSelect(div.querySelector('.marge-pm-ins-doc') as HTMLSelectElement, bId)
        setVal(div.querySelector('.marge-pm-ins-ranges') as HTMLInputElement, '2-3')
        setVal(div.querySelector('.marge-pm-ins-after') as HTMLInputElement, '1')
      })
      await React.act(async () => {
        btnByText(div, 'Insérer').click()
      })
      await until(React, () => !div.querySelector('.marge-pm'))
      await settle(React)
      const ins = (await listDocs()).filter((d) => d.title.includes('-insere'))
      expect(ins.length).toBe(1)
      expect(ins[0].pages).toBe(6)
      expect(await docWidths('-insere')).toEqual([100, 60, 70, 200, 300, 400])

      // 3. rotation définitive +90° de la page 1 sélectionnée → page 1 à 90°
      await React.act(async () => {
        ;(Array.from(div.querySelectorAll('button')).find((b) => (b.title ?? '').includes('Gérer les pages')) as HTMLButtonElement).click()
      })
      await until(React, () => !!div.querySelector('.marge-pm'))
      await React.act(async () => {
        ;(thumbs(div)[0].querySelector('.marge-pm-thumb-in') as HTMLElement).click()
      })
      await React.act(async () => {
        btnByText(div, '+90°').click()
      })
      await until(React, () => !div.querySelector('.marge-pm'))
      await settle(React)
      const { PDFDocument } = await import('pdf-lib')
      const t = (await listDocs()).filter((d) => d.title.includes('-tourne'))[0]
      const pd = await PDFDocument.load(await t.data.arrayBuffer())
      expect(pd.getPageCount()).toBe(4)
      expect(pd.getPages().map((p) => p.getRotation().angle)).toEqual([90, 0, 0, 0])
    } finally {
      root.unmount()
      div.remove()
    }
  })
})
