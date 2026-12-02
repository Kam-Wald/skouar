// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { arrayBuffer?: unknown }).arrayBuffer) {
    ;(Blob.prototype as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = function (this: Blob) {
      return new Promise((res, rej) => {
        const fr = new FileReader()
        fr.onload = () => res(fr.result as ArrayBuffer)
        fr.onerror = () => rej(fr.error)
        fr.readAsArrayBuffer(this)
      })
    }
  }
})

// CacheStorage en mémoire pour les tests
class FakeCache {
  map = new Map<string, Response>()
  async match(url: string): Promise<Response | undefined> {
    return this.map.get(url)
  }
  async put(url: string, res: Response): Promise<void> {
    this.map.set(url, res)
  }
  async keys(): Promise<string[]> {
    return [...this.map.keys()]
  }
  async delete(url: string): Promise<boolean> {
    return this.map.delete(url)
  }
}
const fakeCaches = new Map<string, FakeCache>()
;(globalThis as unknown as { caches: unknown }).caches = {
  open: async (name: string) => {
    if (!fakeCaches.has(name)) fakeCaches.set(name, new FakeCache())
    return fakeCaches.get(name)!
  },
  delete: async (name: string) => fakeCaches.delete(name),
  match: async (url: string) => {
    for (const c of fakeCaches.values()) {
      const hit = await c.match(url)
      if (hit) return hit
    }
    return undefined
  }
}

beforeEach(() => {
  fakeCaches.clear()
  localStorage.clear()
})

import { OCR_ASSETS, OCR_CACHE, docSignature, ocrStatus, pageHasText, prepareOcr, removeOcrResources } from '../src/apps/marge/ocr'
import { cacheFromItems } from '../src/apps/marge/search'
import { deleteOcrOf, listOcrOf, saveOcrRows, setOcrGlobalSearch } from '../src/apps/marge/store'

describe('L5 — Marge OCR : préparation hors ligne et cache', () => {
  it('statut : missing → partial → ready selon le cache, jamais de CDN', async () => {
    expect(await ocrStatus()).toBe('missing')
    const cache = await caches.open(OCR_CACHE)
    await cache.put(OCR_ASSETS[0].url, new Response('x'))
    expect(await ocrStatus()).toBe('partial')
    await cache.put(OCR_ASSETS[1].url, new Response('x'))
    await cache.put(OCR_ASSETS[2].url, new Response('x'))
    expect(await ocrStatus()).toBe('ready')
    for (const a of OCR_ASSETS) expect(a.url).toContain('/ocr/')
  })

  it('prepareOcr télécharge les 3 ressources via fetch (le SW les met en cache) puis confirme « prêt »', async () => {
    const fetched: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url)
      const cache = await caches.open(OCR_CACHE)
      const res = new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-length': '3' } })
      await cache.put(url, res)
      return res
    })
    const progress: string[] = []
    const r = await prepareOcr((d, t, n) => progress.push(`${d}/${t} ${n}`))
    expect(r.ok).toBe(true)
    expect(fetched).toHaveLength(3)
    expect(progress).toHaveLength(3)
    expect(await ocrStatus()).toBe('ready')
    vi.unstubAllGlobals()
  })

  it('removeOcrResources vide le cache → retour à « à préparer »', async () => {
    const cache = await caches.open(OCR_CACHE)
    for (const a of OCR_ASSETS) await cache.put(a.url, new Response('x'))
    expect(await ocrStatus()).toBe('ready')
    await removeOcrResources()
    expect(await ocrStatus()).toBe('missing')
  })

  it('pageHasText : seuil sur la couche texte ; docSignature lie la version du document', () => {
    expect(pageHasText(undefined)).toBe(false)
    expect(pageHasText(cacheFromItems([{ str: 'abc', transform: [1, 0, 0, 1, 0, 0], width: 10, height: 10 }]))).toBe(false)
    expect(pageHasText(cacheFromItems([{ str: 'un texte un peu plus long que vingt caractères', transform: [1, 0, 0, 1, 0, 0], width: 10, height: 10 }]))).toBe(true)
    expect(docSignature({ updatedAt: 5, size: 100 })).toBe('5:100')
  })
})

describe('L5 — persistance du texte reconnu (table ocr de skouar-marge)', () => {
  it('save/list/delete + flag recherche globale', async () => {
    await saveOcrRows([
      { id: 'd1:1', docId: 'd1', page: 1, text: 'Bonjour le monde', docSig: '5:100', at: 1, inGlobalSearch: false },
      { id: 'd1:2', docId: 'd1', page: 2, text: 'Deuxième page', docSig: '5:100', at: 2, inGlobalSearch: false }
    ])
    expect((await listOcrOf('d1'))).toHaveLength(2)
    await setOcrGlobalSearch('d1', true)
    expect((await listOcrOf('d1')).every((r) => r.inGlobalSearch)).toBe(true)
    await deleteOcrOf('d1')
    expect(await listOcrOf('d1')).toHaveLength(0)
  })
})

describe('L5 — panneau OCR (smoke jsdom)', () => {
  it('affiche le statut, prépare l’OCR (fetch mocké) puis « Prêt hors ligne »', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const cache = await caches.open(OCR_CACHE)
      const res = new Response(new Uint8Array([1]), { headers: { 'content-length': '1' } })
      await cache.put(url, res)
      return res
    })
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const OcrPanel = (await import('../src/apps/marge/OcrPanel')).default
    const doc = { id: 'd1', title: 'scan.pdf', data: new Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' }), pages: 3, updatedAt: 1 }
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(OcrPanel, { doc: doc as never, numPages: 3, onJumpToPage: () => {}, onClose: () => {} }))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 200))
    })
    expect(div.textContent).toContain('À préparer')
    const prepBtn = Array.from(div.querySelectorAll('button')).find((b) => b.textContent?.includes('Préparer l’OCR')) as HTMLButtonElement
    await React.act(async () => {
      prepBtn.click()
      await new Promise((r) => setTimeout(r, 200))
    })
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 200))
    })
    expect(div.textContent).toContain('Prêt hors ligne')
    vi.unstubAllGlobals()
    root.unmount()
    div.remove()
  })
})
