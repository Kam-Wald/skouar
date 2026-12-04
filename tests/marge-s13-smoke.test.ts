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

let lastBlob: Blob | null = null
const captured: { name: string; blob: Blob }[] = []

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
  ;(URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => {
    lastBlob = b
    return 'blob:mock'
  }
  ;(URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (lastBlob) captured.push({ name: this.download ?? '', blob: lastBlob })
  }
})

beforeEach(async () => {
  localStorage.clear()
  captured.length = 0
  lastBlob = null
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

async function until(React: any, fn: () => boolean, ms = 5000): Promise<void> {
  await React.act(async () => {
    const t0 = Date.now()
    while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 40))
  })
}

const settle = async (React: any, ms = 250): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

const btnByText = (div: HTMLElement, txt: string): HTMLButtonElement =>
  Array.from(div.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(txt)) as HTMLButtonElement

const blobText = async (b: Blob): Promise<string> => new TextDecoder().decode(await b.arrayBuffer())

async function seed() {
  const { PDFDocument } = await import('pdf-lib')
  const d = await PDFDocument.create()
  d.addPage([200, 300])
  const bytes = await d.save()
  const { addDoc, putAnnot, putPageNote, uid } = await import('../src/apps/marge/store')
  const docId = uid()
  await addDoc({ id: docId, title: 'rapport.pdf', data: new Blob([bytes], { type: 'application/pdf' }), pages: 5, updatedAt: Date.now() })
  await putAnnot({ id: uid(), docId, page: 1, type: 'hl', rects: [[10, 250, 80, 12]], color: '#ffd54a', at: 1 })
  await putAnnot({ id: uid(), docId, page: 1, type: 'text', x: 20, y: 200, color: '#7ec8ff', text: 'Café à relire', size: 16, at: 2 })
  await putPageNote({ id: uid(), docId, page: 2, text: 'page clé', at: 3 })
  return docId
}

const setFile = (input: HTMLInputElement, f: File): void => {
  Object.defineProperty(input, 'files', { value: [f], configurable: true })
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('Marge S13 — export/import (smoke jsdom)', () => {
  it('export JSON (contenu vérifié), export PDF aplati (annotations incrustées, accents), import JSON avec snapshot + Annuler, JSON invalide signalé', async () => {
    const docId = await seed()
    const { React, root, div } = await renderApp()
    try {
      await React.act(async () => {
        ;(div.querySelector('.marge-card') as HTMLElement).click()
      })
      await until(React, () => div.querySelectorAll('.marge-page').length === 5)
      await until(React, () => div.querySelectorAll('.marge-annot-row').length === 3)
      const openExport = async () => {
        await React.act(async () => { div.querySelector<HTMLButtonElement>('.marge-reader-toolbar .content-export-trigger')!.click() })
      }
      const { listAnnots } = await import('../src/apps/marge/store')

      // 1. export JSON → contenu vérifié
      await openExport()
      await React.act(async () => {
        btnByText(div, 'Exporter les annotations + notes').click()
      })
      await until(React, () => captured.some((c) => c.name === 'rapport-annotations.json'))
      const json = JSON.parse(await blobText(captured.find((c) => c.name === 'rapport-annotations.json')!.blob))
      expect(json.title).toBe('rapport.pdf')
      expect(json.annots.length).toBe(2)
      expect(json.pageNotes.length).toBe(1)

      // 2. export PDF aplati → annotations incrustées dans le fichier (texte avec accent présent)
      await openExport()
      await React.act(async () => {
        btnByText(div, 'Exporter ce PDF annoté').click()
      })
      await until(React, () => captured.some((c) => c.name === 'rapport-annote.pdf'))
      const flatBlob = captured.find((c) => c.name === 'rapport-annote.pdf')!.blob
      const { PDFDocument, PDFArray, PDFName, PDFRawStream } = await import('pdf-lib')
      const { inflateSync } = await import('node:zlib')
      const pd = await PDFDocument.load(await flatBlob.arrayBuffer())
      expect(pd.getPageCount()).toBe(1)
      const c = pd.getPages()[0].node.Contents()
      const refs = c instanceof PDFArray ? c.asArray() : [c]
      let content = ''
      for (const r of refs) {
        const s = pd.context.lookup(r)
        if (s instanceof PDFRawStream) {
          const raw = s.getContents()
          const filter = s.dict.get(PDFName.of('Filter'))
          content += filter && String(filter) === '/FlateDecode' ? inflateSync(raw).toString('latin1') : Buffer.from(raw).toString('latin1')
        }
      }
      expect(content).toContain(`<${Buffer.from('Café', 'latin1').toString('hex').toUpperCase()}`)

      // 3. import JSON valide → snapshot en localStorage + annots remplacées + toast Annuler restaure
      const input = div.querySelector('input[type="file"][accept*="json"]') as HTMLInputElement
      const payload = { annots: [{ id: 'x', page: 3, type: 'text', x: 1, y: 1, color: '#000000', text: 'importé é', at: 9 }] }
      await React.act(async () => {
        setFile(input, new File([JSON.stringify(payload)], 'a.json', { type: 'application/json' }))
      })
      await until(React, () => !!div.querySelector('.toast'))
      expect(div.querySelector('.toast')?.textContent).toContain('importées')
      await settle(React)
      let annots = await listAnnots(docId)
      expect(annots.length).toBe(1)
      expect(annots[0].text).toBe('importé é')
      expect(annots[0].page).toBe(3)
      expect(annots[0].docId).toBe(docId)
      expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(true)

      await React.act(async () => {
        ;(div.querySelector('.toast button') as HTMLButtonElement).click()
      })
      await settle(React)
      annots = await listAnnots(docId)
      expect(annots.length).toBe(2)
      expect(annots.some((a) => a.text === 'Café à relire')).toBe(true)

      // 4. JSON invalide → toast clair, rien ne change
      await React.act(async () => {
        setFile(input, new File(['[{oops'], 'bad.json', { type: 'application/json' }))
      })
      await until(React, () => (div.querySelector('.toast')?.textContent ?? '').includes('invalide'))
      expect((await listAnnots(docId)).length).toBe(2)
    } finally {
      root.unmount()
      div.remove()
    }
  })
})
