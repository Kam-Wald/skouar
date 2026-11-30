// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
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
  if (typeof Blob !== 'undefined' && typeof Blob.prototype.arrayBuffer !== 'function') {
    Blob.prototype.arrayBuffer = function (this: Blob): Promise<ArrayBuffer> {
      return new Promise((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(r.result as ArrayBuffer)
        r.onerror = () => rej(r.error)
        r.readAsArrayBuffer(this)
      })
    }
  }
  ;(globalThis as unknown as { createImageBitmap: unknown }).createImageBitmap = vi.fn(async () => ({ width: 800, height: 600, close() {} }))
  const fakeCtx = new Proxy(
    {},
    {
      get: (_t, p) => {
        if (p === 'measureText') return () => ({ width: 42 })
        if (p === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)) })
        if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createPattern') return () => ({ addColorStop() {} })
        return () => undefined
      },
      set: () => true
    }
  )
  HTMLCanvasElement.prototype.getContext = vi.fn(() => fakeCtx) as unknown as typeof HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => cb(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }))) as unknown as typeof HTMLCanvasElement.prototype.toBlob
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/png;base64,AAAA')
  ;(URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn(() => 'blob:fake')
  ;(URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn()
})

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

const settle = async (React: typeof import('react')): Promise<void> => {
  await flush(React, 400)
  await flush(React, 700)
}

async function renderApp() {
  const store = await import('../src/apps/skeud/store')
  await store.clearAll()
  localStorage.clear()
  const u8 = new Uint8Array([137, 80, 78, 71])
  await store.putImage({ id: 'i1', name: 'photo.png', type: 'image/png', size: 4, w: 800, h: 600, blob: new Blob([u8], { type: 'image/png' }), orig: new Blob([u8], { type: 'image/png' }), createdAt: 1, updatedAt: 1 })
  await store.putImage({ id: 'i2', name: 'zebre.jpg', type: 'image/jpeg', size: 4, w: 800, h: 600, blob: new Blob([u8], { type: 'image/jpeg' }), orig: new Blob([u8], { type: 'image/jpeg' }), createdAt: 2, updatedAt: 2 })
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const SkeudApp = (await import('../src/apps/skeud/SkeudApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/skeud'] }, React.createElement(SkeudApp)))
  })
  await flush(React, 350)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  return { React, root, div, store, btn }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

describe('Skeud — SK2 (smoke jsdom, CDC §7.0/§8.A/§8.E)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skeud/store')
    await store.clearAll()
    localStorage.clear()
  })

  it('éditeur : onglets de fichiers, ruban repliable, canevas rendu, barre d’état (dims/zoom/sauvegarde/infos), Ctrl+S enregistre + version, undo/redo, « Revenir à l’original » + Annuler', async () => {
    const { React, div, store, btn } = await renderApp()
    await settle(React)
    // état d'édition non défaut pré-rempli (rotation 90)
    const st0 = await store.loadEdit('i1')
    await store.saveEdit('i1', { ...st0, rot: 90 })

    // ouvrir l'éditeur depuis l'aperçu
    await click(React, btn('Ouvrir photo.png')!)
    await flush(React, 250)
    await click(React, btn('Ouvrir photo.png dans l’éditeur')!)
    await settle(React)

    // coquille éditeur
    expect(btn('Onglet Ajuster')).toBeTruthy()
    expect(btn('Onglet Filtres')).toBeTruthy()
    expect(btn('Onglet Exporter')).toBeTruthy()
    expect(div.querySelector('.sk-canvas-wrap canvas')).toBeTruthy()
    expect(div.textContent).toContain('600×800') // dims après rotation 90
    expect(div.textContent).toContain('modifications non enregistrées')

    // onglet de fichier + ouverture d'une 2e image via « + »
    await click(React, btn('Ouvrir une autre image dans un onglet')!)
    await flush(React, 250)
    await click(React, btn('Ouvrir zebre.jpg dans un onglet')!)
    await settle(React)
    expect(btn('Onglet fichier photo.png')).toBeTruthy()
    expect(btn('Onglet fichier zebre.jpg')).toBeTruthy()
    expect((btn('Onglet fichier zebre.jpg') as HTMLButtonElement).getAttribute('aria-selected')).toBe('true')
    await click(React, btn('Onglet fichier photo.png')!)
    await flush(React, 250)
    expect((btn('Onglet fichier photo.png') as HTMLButtonElement).getAttribute('aria-selected')).toBe('true')
    await click(React, btn('Fermer l’onglet zebre.jpg')!)
    await flush(React, 250)
    expect(btn('Onglet fichier zebre.jpg')).toBeFalsy()

    // ruban : onglet + repli
    await click(React, btn('Onglet Filtres')!)
    await flush(React, 200)
    expect(div.textContent).toContain('Grain & analog')
    await click(React, btn('Replier le ruban')!)
    await flush(React, 200)
    expect(div.querySelector('.sk-ribbon-panel')).toBeFalsy()
    await click(React, btn('Déplier le ruban')!)
    await flush(React, 200)
    expect(div.querySelector('.sk-ribbon-panel')).toBeTruthy()

    // zoom
    await click(React, btn('Zoom 100 %')!)
    await settle(React)
    expect(div.textContent).toContain('100 %')
    await click(React, btn('Zoom ajuster (Fit)')!)
    await settle(React)

    // popover infos
    await click(React, btn('Informations sur l’image')!)
    await flush(React, 250)
    expect(div.textContent).toContain('image/png')
    expect(div.textContent).toContain('Original conservé')

    // Ctrl+S : enregistre (blob remplacé, edited, version auto, « sauvegardé à »)
    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }))
    })
    await settle(React)
    const imgs = await store.listImages()
    const i1 = imgs.find((i) => i.id === 'i1')!
    expect(i1.edited).toBe(true)
    expect(i1.updatedAt).toBeGreaterThan(1)
    expect((await store.listVersions('i1')).length).toBe(1)
    expect(div.textContent).toMatch(/sauvegardé à \d{2}:\d{2}/)

    // « Revenir à l’original » + Annuler de la remise à zéro
    await click(React, btn('Revenir à l’original de photo.png')!)
    await settle(React)
    expect((await store.loadEdit('i1')).rot).toBe(0)
    expect(btn('Annuler la remise à zéro')).toBeTruthy()
    await click(React, btn('Annuler la remise à zéro')!)
    await settle(React)
    expect((await store.loadEdit('i1')).rot).toBe(90)
    // undo/redo : on remet à zéro puis Ctrl+Z / Ctrl+Y
    await click(React, btn('Revenir à l’original de photo.png')!)
    await settle(React)
    expect((await store.loadEdit('i1')).rot).toBe(0)
    await click(React, btn('Annuler (Ctrl+Z)')!)
    await settle(React)
    expect((await store.loadEdit('i1')).rot).toBe(90)
    await click(React, btn('Rétablir (Ctrl+Y)')!)
    await settle(React)
    expect((await store.loadEdit('i1')).rot).toBe(0)
  })
})
