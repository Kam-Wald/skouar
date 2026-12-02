// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'

beforeAll(() => {
  let n = 0
  ;(URL as unknown as { createObjectURL?: unknown }).createObjectURL = () => `blob:mock-${++n}`
  ;(URL as unknown as { revokeObjectURL?: unknown }).revokeObjectURL = () => {}
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
})

// Mock de PhotoSwipe : on capture les options et on pilote les événements
const instances: MockPSWP[] = []
class MockPSWP {
  opts: Record<string, unknown>
  handlers = new Map<string, ((...a: unknown[]) => void)[]>()
  elements: Record<string, unknown>[] = []
  ui = {
    registerElement: (d: Record<string, unknown>) => {
      this.elements.push(d)
      if (typeof d.onInit === 'function') {
        const el = document.createElement(d.isButton ? 'button' : 'div')
        if (typeof d.html === 'string') el.textContent = d.html
        else if (d.html && typeof d.html === 'object') el.textContent = String((d.html as { inner?: string }).inner ?? '')
        document.querySelector('.pswp')?.appendChild(el)
        ;(d.onInit as (e: HTMLElement) => void)(el)
      }
    }
  }
  currSlide = { data: null as unknown }
  destroyed = false
  constructor(opts: Record<string, unknown>) {
    this.opts = opts
    instances.push(this)
  }
  init(): void {
    this.emit('uiRegister')
    const ds = this.opts.dataSource as { __viewerItem?: { id: string; caption: string } }[]
    this.currSlide = { data: ds[Number(this.opts.index ?? 0)] ?? null }
  }
  on(ev: string, fn: (...a: unknown[]) => void): void {
    this.handlers.set(ev, [...(this.handlers.get(ev) ?? []), fn])
  }
  emit(ev: string, ...args: unknown[]): void {
    for (const fn of this.handlers.get(ev) ?? []) fn(...args)
  }
  destroy(): void {
    this.destroyed = true
  }
}
vi.mock('photoswipe', () => ({ default: MockPSWP }))
vi.mock('photoswipe/dist/photoswipe.css', () => ({}))

beforeEach(() => {
  instances.length = 0
  document.body.innerHTML = ''
})

import { openPhotoViewer, type ViewerItem } from '../src/shared/PhotoViewer'

const mkItems = (): ViewerItem[] => [
  { id: 'a', blob: new Blob([new Uint8Array([1])], { type: 'image/png' }), w: 800, h: 600, caption: 'photo a.png' },
  { id: 'b', blob: new Blob([new Uint8Array([2])], { type: 'image/png' }), w: 1024, h: 768, caption: 'photo b.png' }
]

describe('L3 — visionneuse commune PhotoSwipe', () => {
  it('ouvre un conteneur .pswp avec dataSource (src blob URL, dimensions, légende) et index', async () => {
    await openPhotoViewer(mkItems(), 1)
    expect(document.querySelector('.pswp')).toBeTruthy()
    expect(document.querySelector('.pswp')?.getAttribute('role')).toBe('dialog')
    const inst = instances[0]
    const ds = inst.opts.dataSource as { src: string; width: number; height: number; alt: string }[]
    expect(ds).toHaveLength(2)
    expect(ds[1].width).toBe(1024)
    expect(ds[0].alt).toBe('photo a.png')
    expect(inst.opts.index).toBe(1)
    expect(ds[0].src.startsWith('blob:')).toBe(true)
  })

  it('fermeture : destroy, conteneur retiré, URL révoquées, focus rendu à l’élément d’origine', async () => {
    const revoked: string[] = []
    const origRevoke = URL.revokeObjectURL.bind(URL)
    URL.revokeObjectURL = (u: string) => {
      revoked.push(u)
      origRevoke(u)
    }
    const btn = document.createElement('button')
    document.body.appendChild(btn)
    btn.focus()
    await openPhotoViewer(mkItems(), 0, { returnFocus: btn })
    const inst = instances[0]
    const ds = inst.opts.dataSource as { src: string }[]
    inst.emit('close')
    expect(inst.destroyed).toBe(true)
    expect(document.querySelector('.pswp')).toBeNull()
    expect(revoked).toEqual(ds.map((d) => d.src))
    expect(document.activeElement).toBe(btn)
    URL.revokeObjectURL = origRevoke
  })

  it('légende mise à jour au changement de diapo ; action contextuelle enregistrée seulement si fournie', async () => {
    let actionItem: ViewerItem | null = null
    await openPhotoViewer(mkItems(), 0, {
      action: { label: '⭐ Utiliser comme référence', ariaLabel: 'ref', onClick: (it) => (actionItem = it) }
    })
    const inst = instances[0]
    const caption = inst.elements.find((e) => e.name === 'skouar-caption')
    const action = inst.elements.find((e) => e.name === 'skouar-action')
    expect(caption).toBeTruthy()
    expect(action).toBeTruthy()
    const ds = inst.opts.dataSource as { __viewerItem?: ViewerItem }[]
    inst.currSlide = { data: ds[1] }
    inst.emit('change')
    const capEl = document.querySelector('.skouar-pswp-caption')
    expect(capEl?.textContent).toBe('photo b.png')
    const onClick = action!.onClick as (e: unknown, el: unknown, p: MockPSWP) => void
    onClick(null, null, inst)
    expect(actionItem?.id).toBe('b')
  })

  it('sans action : pas de bouton skouar-action', async () => {
    await openPhotoViewer(mkItems(), 0)
    expect(instances[0].elements.some((e) => e.name === 'skouar-action')).toBe(false)
  })

  it('liste vide : rien n’est ouvert', async () => {
    await openPhotoViewer([], 0)
    expect(instances.length).toBe(0)
    expect(document.querySelector('.pswp')).toBeNull()
  })
})
