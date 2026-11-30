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
  return { React, root, div, store, btn, inp }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const setVal = async (React: typeof import('react'), el: HTMLInputElement, value: string): Promise<void> => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function openEditor(React: typeof import('react'), btn: (l: string) => HTMLButtonElement | undefined): Promise<void> {
  await click(React, btn('Ouvrir photo.png')!)
  await flush(React, 250)
  await click(React, btn('Ouvrir photo.png dans l’éditeur')!)
  await settle(React)
}

describe('Skeud — SK4 Filtres & Cadres (smoke jsdom, CDC §7.B–C)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skeud/store')
    await store.clearAll()
    localStorage.clear()
  })

  it('onglet Filtres : 10 sliders, presets, pack grain, mes presets (kv), auto (histogramme), réinitialiser, repli des réglages fins', async () => {
    const { React, div, store, btn, inp } = await renderApp()
    await settle(React)
    await openEditor(React, btn)
    await click(React, btn('Onglet Filtres')!)
    await flush(React, 300)

    expect(inp('Filtre Luminosité')).toBeTruthy()
    expect(inp('Filtre Netteté')).toBeTruthy()
    expect(btn('Preset Naturel')).toBeTruthy()
    expect(btn('Preset N&B')).toBeTruthy()
    expect(btn('Grain Grain argentique')).toBeTruthy()
    expect(btn('Grain Magnétoscope')).toBeTruthy()

    await setVal(React, inp('Filtre Luminosité')!, '1.4')
    await settle(React)
    expect((await store.loadEdit('i1')).filter.brightness).toBe(1.4)

    await click(React, btn('Preset N&B')!)
    await settle(React)
    let st = await store.loadEdit('i1')
    expect(st.filter.grayscale).toBe(1)
    expect(st.filter.brightness).toBe(1)

    await click(React, btn('Grain Grain argentique')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.grain).not.toBeNull()
    expect(st.grain!.amount).toBe(0.5)

    await setVal(React, inp('Nom du preset')!, 'Nuit')
    await flush(React, 150)
    await click(React, btn('Sauvegarder le preset')!)
    await flush(React, 250)
    const saved = (await store.kv.loadKV('skpresets')) as { id: string; label: string }[]
    expect(saved.length).toBe(1)
    expect(saved[0].label).toBe('Nuit')
    expect(btn('Mon preset Nuit')).toBeTruthy()

    await setVal(React, inp('Filtre Contraste')!, '1.5')
    await settle(React)
    await click(React, btn('Mon preset Nuit')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.filter.grayscale).toBe(1)
    expect(st.filter.contrast).toBe(1.1)

    await click(React, btn('Supprimer le preset Nuit')!)
    await flush(React, 250)
    expect(((await store.kv.loadKV('skpresets')) as unknown[]).length).toBe(0)

    await click(React, btn('Amélioration automatique')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.filter.brightness).toBe(1.8)
    expect(st.filter.contrast).toBe(1.6)

    await click(React, btn('Réinitialiser les filtres')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.filter.brightness).toBe(1)
    expect(st.filter.contrast).toBe(1)
    expect(st.grain).toBeNull()

    await click(React, btn('Réglages fins des filtres')!)
    await flush(React, 200)
    expect(inp('Filtre Luminosité')).toBeFalsy()
    await click(React, btn('Réglages fins des filtres')!)
    await flush(React, 200)
    expect(inp('Filtre Luminosité')).toBeTruthy()
    expect(div.querySelectorAll('.sk-preset-btn').length).toBe(20)
  })

  it('onglet Cadres : 30 presets avec vignettes, réglages fins (filet/vignette/passe-partout), preset combiné', async () => {
    const { React, div, store, btn, inp } = await renderApp()
    await settle(React)
    await openEditor(React, btn)
    await click(React, btn('Onglet Cadres')!)
    await flush(React, 300)

    expect(div.querySelectorAll('.sk-preset-btn').length).toBe(30)
    expect(div.querySelectorAll('.sk-frame-thumb').length).toBe(30)
    expect(btn('Cadre Filet')).toBeTruthy()
    expect(btn('Cadre Passe-partout doré')).toBeTruthy()

    await click(React, btn('Cadre Filet')!)
    await settle(React)
    let st = await store.loadEdit('i1')
    expect(st.frame.border).toBe(true)

    await setVal(React, inp('Épaisseur du filet')!, '20')
    await settle(React)
    expect((await store.loadEdit('i1')).frame.borderWidth).toBe(20)

    await setVal(React, inp('Couleur du filet')!, '#ff0000')
    await settle(React)
    expect((await store.loadEdit('i1')).frame.borderColor).toBe('#ff0000')

    await click(React, btn('Activer vignette')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.frame.vignette).toBe(true)

    await setVal(React, inp('Intensité de la vignette')!, '0.8')
    await settle(React)
    expect((await store.loadEdit('i1')).frame.vig).toBe(0.8)

    await click(React, btn('Cadre Passe-partout doré')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.frame.mat).toBe(true)
    expect(st.frame.gold).toBe(true)
    expect(st.frame.borderWidth).toBe(8)

    await click(React, btn('Activer passe-partout')!)
    await settle(React)
    expect((await store.loadEdit('i1')).frame.mat).toBe(false)
  })
})
