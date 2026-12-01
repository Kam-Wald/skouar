// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

// pdf.js mocké pour ouvrir un document en jsdom (comme les smoke Marge)
vi.mock('../src/apps/marge/pdf', () => ({
  CMAPS_URL: '',
  FONTS_URL: '',
  loadDoc: async () => ({
    numPages: 5,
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

async function until(React: typeof import('react'), fn: () => boolean, ms = 4000): Promise<void> {
  await React.act(async () => {
    const t0 = Date.now()
    while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 40))
  })
}

async function seedDoc(title: string, pages: number, lastPage?: number, blobKo = 0): Promise<string> {
  const { PDFDocument } = await import('pdf-lib')
  const store = await import('../src/apps/marge/store')
  const d = await PDFDocument.create()
  for (let i = 0; i < 2; i++) d.addPage([100, 100])
  let bytes = await d.save()
  if (blobKo) bytes = new Uint8Array([...bytes, ...new Uint8Array(blobKo * 1024)]).slice().buffer as ArrayBuffer
  const id = store.uid()
  await store.addDoc({ id, title, data: new Blob([bytes], { type: 'application/pdf' }), pages, updatedAt: Date.now(), ...(lastPage ? { lastPage } : {}) })
  return id
}

describe('lot 5 — Marge : reprises de lecture allégées + lien profond', () => {
  beforeEach(async () => {
    localStorage.clear()
    const store = await import('../src/apps/marge/store')
    await store.docsT.clear()
    await store.db.table('kv').clear()
    await store.db.table('annots').clear()
    await store.db.table('pageNotes').clear()
    await store.db.table('folders').clear()
  })

  it('listReadingProgress ne lit aucun binaire PDF en régime permanent (index kv), migration unique', async () => {
    const store = await import('../src/apps/marge/store')
    const ids: string[] = []
    for (let i = 0; i < 5; i++) ids.push(await seedDoc(`gros-${i}.pdf`, 100, 10 + i * 10, 256))
    // 1er appel : migration unique (balaye docs une fois), puis régime kv
    const first = await store.listReadingProgress()
    expect(first.length).toBe(5)
    const orig = store.docsT.toArray.bind(store.docsT)
    let octets = 0
    let calls = 0
    ;(store.docsT as unknown as { toArray: typeof orig }).toArray = async (...a: unknown[]) => {
      calls++
      const rows = (await orig(...(a as []))) as { data?: ArrayBuffer }[]
      octets += rows.reduce((s, r) => s + (r.data?.byteLength ?? 0), 0)
      return rows as never
    }
    const t0 = Date.now()
    const second = await store.listReadingProgress()
    const ms = Date.now() - t0
    expect(second.length).toBe(5)
    expect(calls).toBe(0)
    expect(octets).toBe(0)
    console.log(`APRES lot5: listReadingProgress -> ${second.length} reprises, ${octets} octets de binaires lus, ${ms} ms`)
    // tri : plus grosse progression d'abord
    expect(second[0].id).toBe(ids[4])
  })

  it('index kv synchronisé : lastPage via updateDoc, renommage, retour page 1, suppression', async () => {
    const store = await import('../src/apps/marge/store')
    const id = await seedDoc('rapport.pdf', 50)
    expect((await store.listReadingProgress()).length).toBe(0)
    await store.updateDoc(id, { lastPage: 12 })
    let l = await store.listReadingProgress()
    expect(l).toEqual([{ id, title: 'rapport.pdf', lastPage: 12, pages: 50 }])
    await store.updateDoc(id, { title: 'rapport-final.pdf' })
    l = await store.listReadingProgress()
    expect(l[0].title).toBe('rapport-final.pdf')
    await store.updateDoc(id, { lastPage: 1 })
    expect((await store.listReadingProgress()).length).toBe(0)
    await store.updateDoc(id, { lastPage: 30 })
    await store.deleteDoc(id)
    expect((await store.listReadingProgress()).length).toBe(0)
  })

  it('lien profond : /app/marge?doc=<id> ouvre le bon PDF à sa dernière page', async () => {
    const id = await seedDoc('contrat.pdf', 5, 4)
    await seedDoc('autre.pdf', 5, 2)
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
      expect(pageIn.value).toBe('4')
      expect(div.querySelector('.marge-side')).toBeTruthy()
    } finally {
      await React.act(async () => {
        root.unmount()
      })
      div.remove()
    }
  })

  it('lien profond vers un PDF supprimé : retour à la bibliothèque avec message clair', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const MargeApp = (await import('../src/apps/marge/MargeApp')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    try {
      await React.act(async () => {
        root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/marge?doc=introuvable'] }, React.createElement(MargeApp)))
      })
      await until(React, () => !!div.querySelector('.toast'))
      expect(div.querySelector('.toast')?.textContent).toContain('n’existe plus')
      expect(div.querySelector('.marge-lib')).toBeTruthy()
      expect(div.querySelector('.marge-page-in')).toBeNull()
    } finally {
      await React.act(async () => {
        root.unmount()
      })
      div.remove()
    }
  })
})
