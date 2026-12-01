// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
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
  const { docsT, db } = await import('../src/apps/marge/store')
  await docsT.clear()
  await db.table('kv').clear()
})

async function until(React: any, fn: () => boolean, ms = 4000): Promise<void> {
  await React.act(async () => {
    const t0 = Date.now()
    while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 40))
  })
}

describe('Launcher — bandeau « reprises de lecture » (lecture seule de skouar-marge)', () => {
  it('affiche « titre — laissé page N » pour les documents en cours, pas les autres', async () => {
    const { PDFDocument } = await import('pdf-lib')
    const { addDoc, uid } = await import('../src/apps/marge/store')
    const mk = async (title: string, pages: number, lastPage?: number): Promise<string> => {
      const d = await PDFDocument.create()
      for (let i = 0; i < 2; i++) d.addPage([100, 100])
      const bytes = await d.save()
      const id = uid()
      await addDoc({ id, title, data: new Blob([bytes], { type: 'application/pdf' }), pages, updatedAt: Date.now(), ...(lastPage ? { lastPage } : {}) })
      return id
    }
    const idContrat = await mk('contrat.pdf', 100, 87)
    await mk('notes.pdf', 40, 12)
    await mk('jamais-ouvert.pdf', 30)

    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const LauncherHome = (await import('../src/launcher/LauncherHome')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    try {
      await React.act(async () => {
        root.render(React.createElement(MemoryRouter, null, React.createElement(LauncherHome)))
      })
      await until(React, () => !!div.querySelector('.launcher-reading'))
      const band = div.querySelector('.launcher-reading') as HTMLElement
      expect(band.textContent).toContain('Reprises de lecture')
      expect(band.textContent).toContain('contrat.pdf — laissé page 87')
      expect(band.textContent).toContain('notes.pdf — laissé page 12')
      expect(band.textContent).not.toContain('jamais-ouvert')
      const item = band.querySelector('.launcher-reading-item') as HTMLAnchorElement
      expect(item.getAttribute('href')).toBe(`/app/marge?doc=${idContrat}`)
      // la tuile Marge reste présente
      expect(div.querySelector('.app-tile[data-app-id="marge"]')).not.toBeNull()
    } finally {
      root.unmount()
      div.remove()
    }
  })

  it('pas de bandeau quand aucun document n’est en cours de lecture', async () => {
    const { PDFDocument } = await import('pdf-lib')
    const { addDoc, uid } = await import('../src/apps/marge/store')
    const d = await PDFDocument.create()
    d.addPage([100, 100])
    const bytes = await d.save()
    await addDoc({ id: uid(), title: 'lu.pdf', data: new Blob([bytes], { type: 'application/pdf' }), pages: 10, updatedAt: Date.now(), lastPage: 1 })

    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const LauncherHome = (await import('../src/launcher/LauncherHome')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    try {
      await React.act(async () => {
        root.render(React.createElement(MemoryRouter, null, React.createElement(LauncherHome)))
      })
      await React.act(async () => {
        await new Promise((r) => setTimeout(r, 400))
      })
      expect(div.querySelector('.launcher-reading')).toBeNull()
    } finally {
      root.unmount()
      div.remove()
    }
  })
})
