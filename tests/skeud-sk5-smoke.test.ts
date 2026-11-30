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
  const ta = (label: string): HTMLTextAreaElement | undefined =>
    Array.from(div.querySelectorAll('textarea')).find((e) => e.getAttribute('aria-label') === label) as HTMLTextAreaElement | undefined
  return { React, root, div, store, btn, inp, sel, ta }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const setInput = async (React: typeof import('react'), el: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> => {
  await React.act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const setSelect = async (React: typeof import('react'), el: HTMLSelectElement, value: string): Promise<void> => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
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

describe('Skeud — SK5 Calques typés (smoke jsdom, CDC §7.D)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skeud/store')
    await store.clearAll()
    localStorage.clear()
  })

  it('panneau Calques : CRUD des 5 types, édition complète du texte, visibilité, opacité, ordre, duplication, suppression, centrage', async () => {
    const { React, div, store, btn, inp, sel, ta } = await renderApp()
    await settle(React)
    await openEditor(React, btn)
    await click(React, btn('Onglet Calques')!)
    await flush(React, 300)
    expect(div.textContent).toContain('Aucun calque')

    await click(React, btn('Ajouter un texte')!)
    await settle(React)
    let st = await store.loadEdit('i1')
    expect(st.layers.length).toBe(1)
    expect(st.layers[0].kind).toBe('text')
    expect(btn('Sélectionner le calque Texte')!.getAttribute('aria-pressed')).toBe('true')

    await setInput(React, ta('Texte du calque')!, 'Bonjour')
    await setInput(React, inp('Nom du calque')!, 'Titre')
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.layers[0].name).toBe('Titre')
    if (st.layers[0].kind === 'text') expect(st.layers[0].text).toBe('Bonjour')

    await setSelect(React, sel('Police du texte')!, 'Georgia, serif')
    await click(React, btn('Gras du texte')!)
    await setInput(React, inp('Taille du texte')!, '0.1')
    await setInput(React, inp('Couleur du texte')!, '#ff0000')
    await settle(React)
    st = await store.loadEdit('i1')
    const txt = st.layers[0]
    if (txt.kind === 'text') {
      expect(txt.font).toBe('Georgia, serif')
      expect(txt.bold).toBe(true)
      expect(txt.size).toBe(0.1)
      expect(txt.color).toBe('#ff0000')
    }

    await click(React, btn('Ajouter un sticker')!)
    await settle(React)
    await setSelect(React, sel('Emoji du sticker')!, '🐱')
    await setInput(React, inp('Taille du sticker')!, '0.2')
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.layers.length).toBe(2)
    expect(st.layers[1].kind).toBe('sticker')
    if (st.layers[1].kind === 'sticker') {
      expect(st.layers[1].emoji).toBe('🐱')
      expect(st.layers[1].size).toBe(0.2)
    }

    await click(React, btn('Ajouter une forme')!)
    await settle(React)
    await setSelect(React, sel('Type de forme')!, 'number')
    await setInput(React, inp('Couleur de la forme')!, '#00ff00')
    await setInput(React, inp('Épaisseur de la forme')!, '12')
    await setInput(React, inp('Numéro de la forme')!, '3')
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.layers.length).toBe(3)
    const sh = st.layers[2]
    if (sh.kind === 'shape') {
      expect(sh.shape).toBe('number')
      expect(sh.color).toBe('#00ff00')
      expect(sh.width).toBe(12)
      expect(sh.num).toBe(3)
    }

    await click(React, btn('Ajouter un masque')!)
    await settle(React)
    await setSelect(React, sel('Mode du masque')!, 'pixel')
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.layers.length).toBe(4)
    if (st.layers[3].kind === 'mask') expect(st.layers[3].mode).toBe('pixel')

    await click(React, btn('Ajouter une image')!)
    await flush(React, 250)
    await click(React, btn('Calque image zebre.jpg')!)
    await settle(React)
    await setSelect(React, sel('Mode de fusion de l\'image')!, 'multiply')
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.layers.length).toBe(5)
    const il = st.layers[4]
    if (il.kind === 'image') {
      expect(il.imgId).toBe('i2')
      expect(il.blend).toBe('multiply')
    }

    await click(React, btn('Basculer la visibilité de Image')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.layers[4].visible).toBe(false)
    await click(React, btn('Basculer la visibilité de Image')!)
    await settle(React)
    expect((await store.loadEdit('i1')).layers[4].visible).toBe(true)

    await setInput(React, inp('Opacité de Titre')!, '0.5')
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.layers[0].opacity).toBe(0.5)

    const orderBefore = (await store.loadEdit('i1')).layers.map((l) => l.name)
    await click(React, btn('Monter le calque Titre')!)
    await settle(React)
    const orderAfter = (await store.loadEdit('i1')).layers.map((l) => l.name)
    expect(orderAfter).not.toEqual(orderBefore)
    expect(orderAfter[1]).toBe('Titre')
    await click(React, btn('Descendre le calque Titre')!)
    await settle(React)
    expect((await store.loadEdit('i1')).layers.map((l) => l.name)).toEqual(orderBefore)

    await click(React, btn('Dupliquer le calque Titre')!)
    await settle(React)
    st = await store.loadEdit('i1')
    expect(st.layers.length).toBe(6)
    expect(st.layers.some((l) => l.name === 'Titre copie')).toBe(true)
    await click(React, btn('Supprimer le calque Titre copie')!)
    await settle(React)
    expect((await store.loadEdit('i1')).layers.length).toBe(5)

    await click(React, btn('Sélectionner le calque Titre')!)
    await flush(React, 200)
    await click(React, btn('Centrer horizontalement')!)
    await settle(React)
    st = await store.loadEdit('i1')
    const t0 = st.layers.find((l) => l.name === 'Titre')!
    expect(t0.x).toBeCloseTo(0.325, 3) // (800 - 280) / 2 / 800 avec mesure 7 chars * 80px * 0.5 = 280
  })

  it('canevas en mode calque : clic sélectionne, drag déplace (avec aimantation), poignée redimensionne', async () => {
    const { React, div, store, btn } = await renderApp()
    await settle(React)
    await openEditor(React, btn)
    await click(React, btn('Onglet Calques')!)
    await flush(React, 300)
    await click(React, btn('Ajouter un texte')!)
    await settle(React)
    const cv = div.querySelector('.sk-stage canvas') as HTMLCanvasElement
    expect(cv).toBeTruthy()

    // calque texte : x=0.1,y=0.1, size 0.06 -> bornes (80,60,360,60) sur 800x600, centre (260,90)
    await pointer(React, cv, 'pointerdown', { clientX: 260, clientY: 90 })
    await flush(React, 200)
    expect(btn('Sélectionner le calque Texte')!.getAttribute('aria-pressed')).toBe('true')
    await pointer(React, cv, 'pointerup', { clientX: 310, clientY: 120 })
    await settle(React)
    let st = await store.loadEdit('i1')
    expect(st.layers[0].x).toBeCloseTo(0.1625, 4) // 130/800
    expect(st.layers[0].y).toBeCloseTo(0.15, 4) // (60+30)/600

    // poignée bas-droite (490,150) après déplacement -> resize (on vise 485,145, à l'intérieur) ; relâcher en (590,170) : scale = (590-130)/360
    await pointer(React, cv, 'pointerdown', { clientX: 485, clientY: 145 })
    await flush(React, 150)
    await pointer(React, cv, 'pointerup', { clientX: 590, clientY: 170 })
    await settle(React)
    st = await store.loadEdit('i1')
    if (st.layers[0].kind === 'text') expect(st.layers[0].size).toBeCloseTo(0.0767, 3)
  })
})
