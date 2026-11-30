// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

let putCount = 0
const clipWrites: string[] = []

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
        if (p === 'putImageData') return () => { putCount++ }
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

const pointer = async (React: typeof import('react'), el: HTMLElement, type: string, init: MouseEventInit): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }))
  })
}

async function openEditor(React: typeof import('react'), btn: (l: string) => HTMLButtonElement | undefined): Promise<void> {
  await click(React, btn('Ouvrir photo.png')!)
  await flush(React, 250)
  await click(React, btn('Ouvrir photo.png dans l’éditeur')!)
  await settle(React)
}

describe('Skeud — SK3 Ajuster (smoke jsdom, CDC §7.A)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skeud/store')
    await store.clearAll()
    localStorage.clear()
    putCount = 0
    clipWrites.length = 0
  })

  it('panneau Ajuster : recadrage (saisie chiffrée + ratio 1:1 + presets sociaux + annulation), rotation 90/miroirs/rotation libre, redimension verrouillé puis déverrouillé, comparatif avant/après', async () => {
    const { React, div, store, btn, inp } = await renderApp()
    await settle(React)
    await openEditor(React, btn)
    expect(btn('Onglet Ajuster')).toBeTruthy()
    expect(div.textContent).toContain('800×600')

    await click(React, btn('Outil Recadrer')!)
    await flush(React, 250)
    expect(inp('Recadrage largeur')).toBeTruthy()
    expect(inp('Recadrage hauteur')).toBeTruthy()
    expect(btn('Ratio 1:1')).toBeTruthy()
    expect(btn('Ratio Couverture Facebook')).toBeTruthy()
    expect(btn('Ratio Pinterest 2:3')).toBeTruthy()
    expect(btn('Ratio Miniature YouTube')).toBeTruthy()

    await setVal(React, inp('Recadrage largeur')!, '400')
    await settle(React)
    let st = await store.loadEdit('i1')
    expect(st.crop).toEqual({ x: 0, y: 0, w: 400, h: 600 })
    expect(div.textContent).toContain('400×600')

    await click(React, btn('Ratio 1:1')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.crop!.w).toBe(400)
    expect(st.crop!.h).toBe(st.crop!.w)

    await click(React, btn('Annuler le recadrage')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.crop).toBeNull()
    expect(div.textContent).toContain('800×600')

    await click(React, btn('Pivoter de 90 degrés')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.rot).toBe(90)
    expect(div.textContent).toContain('600×800')

    await click(React, btn('Miroir horizontal')!)
    await settle(React)
    expect((await store.loadEdit('i1')).flipH).toBe(true)

    await setVal(React, inp('Rotation libre en degrés')!, '10')
    await settle(React)
    expect((await store.loadEdit('i1')).fineRot).toBe(10)

    await setVal(React, inp('Largeur de sortie en pixels')!, '400')
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.size).toEqual({ w: 400, h: 300 })

    await click(React, btn('Verrouiller le ratio')!)
    await flush(React, 200)
    await setVal(React, inp('Hauteur de sortie en pixels')!, '200')
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.size).toEqual({ w: 400, h: 200 })

    await click(React, btn('Comparer avant/après')!)
    await settle(React)
    expect(div.querySelectorAll('.sk-compare canvas').length).toBe(2)
    expect(div.querySelector('input[aria-label="Position du comparatif avant/après"]')).toBeTruthy()
    await click(React, btn('Comparer avant/après')!)
    await flush(React, 250)
    expect(div.querySelector('.sk-compare')).toBeFalsy()
  })

  it('canevas : redressement par ligne tracée, gomme magique (putImageData + toast), pipette Alt+clic (clipboard + nuancier kv)', async () => {
    const { React, div, store, btn } = await renderApp()
    await settle(React)
    await openEditor(React, btn)

    await click(React, btn('Outil Redresser (ligne)')!)
    await flush(React, 250)
    const cv = div.querySelector('.sk-stage canvas') as HTMLCanvasElement
    expect(cv).toBeTruthy()
    await pointer(React, cv, 'pointerdown', { clientX: 0, clientY: 0 })
    await pointer(React, cv, 'pointerup', { clientX: 100, clientY: 50 })
    await settle(React)
    const st1 = await store.loadEdit('i1')
    expect(st1.fineRot).toBeCloseTo(-26.6, 5)
    expect(div.textContent).toContain('Redressé')

    await click(React, btn('Outil Gomme magique')!)
    await flush(React, 250)
    expect(div.querySelector('input[aria-label="Tolérance de la gomme magique"]')).toBeTruthy()
    await pointer(React, cv, 'pointerdown', { clientX: 10, clientY: 10 })
    await settle(React)
    expect(putCount).toBeGreaterThanOrEqual(1)
    expect(div.querySelector('.sk-toast')?.textContent ?? '').toContain('Fond effacé')

    await pointer(React, cv, 'pointerdown', { clientX: 10, clientY: 10, altKey: true })
    await settle(React)
    expect(clipWrites).toContain('#000000')
    const colors = await store.kv.loadKV<string[]>('skcolors')
    expect(colors).toContain('#000000')
    await click(React, btn('Outil Pipette')!)
    await flush(React, 250)
    expect(btn('Copier la couleur #000000')).toBeTruthy()
  })
})
