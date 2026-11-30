// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

const clipWrites: string[] = []
const anchorClicks: string[] = []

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
        if (p === 'getImageData') return (_x: number, _y: number, w: number, h: number) => {
          const d = new Uint8ClampedArray(Math.max(4, w * h * 4))
          for (let i = 3; i < d.length; i += 4) d[i] = 255
          return { data: d }
        }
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
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (t: string) => { clipWrites.push(t); return Promise.resolve() } }
  })
  HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
    anchorClicks.push(this.download)
  }) as unknown as typeof HTMLAnchorElement.prototype.click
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
  const inp = (label: string): HTMLInputElement | undefined =>
    Array.from(div.querySelectorAll('input')).find((e) => e.getAttribute('aria-label') === label) as HTMLInputElement | undefined
  const sel = (label: string): HTMLSelectElement | undefined =>
    Array.from(div.querySelectorAll('select')).find((e) => e.getAttribute('aria-label') === label) as HTMLSelectElement | undefined
  return { React, root, div, store, btn, inp, sel }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const setInput = async (React: typeof import('react'), el: HTMLInputElement, value: string): Promise<void> => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const setSelect = async (React: typeof import('react'), el: HTMLSelectElement, value: string): Promise<void> => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

async function openEditor(React: typeof import('react'), btn: (l: string) => HTMLButtonElement | undefined): Promise<void> {
  await click(React, btn('Ouvrir photo.png')!)
  await flush(React, 250)
  await click(React, btn('Ouvrir photo.png dans l’éditeur')!)
  await settle(React)
}

describe('Skeud — SK6 Exporter & transverses (smoke jsdom, CDC §7.E/§8.B–C)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skeud/store')
    await store.clearAll()
    localStorage.clear()
    clipWrites.length = 0
    anchorClicks.length = 0
  })

  it('onglet Exporter : format/qualité mémorisés en kv, téléchargement, WebM (toast si indisponible), palette 5 couleurs copiable, template 1 clic', async () => {
    const { React, div, store, btn, inp, sel } = await renderApp()
    await settle(React)
    await openEditor(React, btn)
    await click(React, btn('Onglet Exporter')!)
    await flush(React, 300)

    await setSelect(React, sel('Format d\'export')!, 'image/webp')
    await setInput(React, inp('Qualité de l\'export')!, '0.8')
    await settle(React)
    const exp = await store.kv.loadKV('skexp')
    expect(exp).toMatchObject({ type: 'image/webp', quality: 0.8 })

    await click(React, btn('Télécharger l\'image')!)
    await settle(React)
    expect(anchorClicks).toContain('photo.webp')
    expect(div.querySelector('.sk-toast')?.textContent ?? '').toContain('exportée')

    await click(React, btn('Exporter en WebM animé (3 secondes)')!)
    await settle(React)
    expect(div.querySelector('.sk-toast')?.textContent ?? '').toContain('WebM')

    await click(React, btn('Extraire les 5 couleurs dominantes')!)
    await settle(React)
    const sw = btn('Couleur dominante #000000')
    expect(sw).toBeTruthy()
    await click(React, sw!)
    await flush(React, 250)
    expect(clipWrites).toContain('#000000')
    expect(await store.kv.loadKV('skcolors')).toContain('#000000')

    await click(React, btn('Template Carte postale')!)
    await settle(React)
    const st = await store.loadEdit('i1')
    expect(st.crop).toEqual({ x: 0, y: 33, w: 800, h: 533 })
    expect(st.size).toEqual({ w: 1500, h: 1000 })
    expect(st.frame.polaroid).toBe(true)
    expect(st.layers.length).toBe(1)
  })

  it('bibliothèque : lot ZIP (2 images sélectionnées) + montage en planche ajouté à la bibliothèque', async () => {
    const { React, div, store, btn, inp, sel } = await renderApp()
    await settle(React)

    await click(React, inp('Sélectionner photo.png')!)
    await flush(React, 150)
    await click(React, inp('Sélectionner zebre.jpg')!)
    await flush(React, 250)
    expect(btn('Traitement par lot')).toBeTruthy()

    await click(React, btn('Traitement par lot')!)
    await flush(React, 250)
    await setSelect(React, sel('Format du lot')!, 'image/webp')
    await click(React, btn('Exporter le lot (ZIP)')!)
    await settle(React)
    expect(anchorClicks).toContain('skeud-lot-2images.zip')
    expect(div.querySelector('.sk-toast')?.textContent ?? '').toContain('Lot de 2 images')

    await click(React, btn('Montage en planche')!)
    await flush(React, 250)
    await setSelect(React, sel('Disposition du montage')!, 'g4')
    await click(React, btn('Créer le montage (PNG)')!)
    await settle(React)
    const imgs = await store.listImages()
    expect(imgs.length).toBe(3)
    expect(imgs.some((i) => i.name.startsWith('Montage'))).toBe(true)
    expect(div.querySelector('.sk-toast')?.textContent ?? '').toContain('Montage créé')
  })
})
