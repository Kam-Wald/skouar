import { describe, it, expect } from 'vitest'
import {
  BLEND_MODES,
  SHAPE_KINDS,
  blendOp,
  newImageLayer,
  newMaskLayer,
  newShapeLayer,
  newStickerLayer,
  newTextLayer,
  layerBounds,
  layerDims,
  hitLayer,
  topHit,
  snapCoord,
  SNAP_TOL,
  moveLayer,
  duplicateLayer,
  patchLayer,
  normalizeLayer,
  normalizeEdit,
  DEFAULT_EDIT,
  type Layer
} from '../src/apps/skeud/logic'

const measure = (t: string, px: number): number => t.length * px * 0.5

describe('skeud SK5 — logique pure Calques typés (CDC §7.D)', () => {
  it('BLEND_MODES : 4 modes avec leurs opérations canvas', () => {
    expect(BLEND_MODES.map((b) => b.id)).toEqual(['normal', 'multiply', 'screen', 'overlay'])
    expect(blendOp('normal')).toBe('source-over')
    expect(blendOp('multiply')).toBe('multiply')
    expect(blendOp('screen')).toBe('screen')
    expect(blendOp('overlay')).toBe('overlay')
  })

  it('SHAPE_KINDS : flèche, cercle, surlignage, numéro', () => {
    expect(SHAPE_KINDS.map((k) => k.id)).toEqual(['arrow', 'circle', 'highlight', 'number'])
  })

  it('constructeurs : chaque type a name/visible/opacity/rot par défaut', () => {
    const t = newTextLayer('t1')
    expect(t).toMatchObject({ kind: 'text', name: 'Texte', visible: true, opacity: 1, rot: 0 })
    expect(newStickerLayer('s1', '⭐')).toMatchObject({ kind: 'sticker', name: 'Sticker', size: 0.15 })
    expect(newImageLayer('i1', 'img9')).toMatchObject({ kind: 'image', imgId: 'img9', blend: 'normal', w: 0.5, h: 0.5 })
    expect(newShapeLayer('f1', 'circle')).toMatchObject({ kind: 'shape', shape: 'circle', color: '#ff3b30' })
    expect(newMaskLayer('m1')).toMatchObject({ kind: 'mask', mode: 'blur' })
  })

  it('normalizeLayer : un calque v1 (sans name/visible/opacity) est complété', () => {
    const old = { id: 'x', kind: 'text', text: 'Salut', x: 0.2, y: 0.3, font: 'Arial', size: 0.1, color: '#fff', bg: '#000', bgOpacity: 0.2, lineHeight: 1.2, bold: true, italic: false, align: 'center' }
    const l = normalizeLayer(old)
    expect(l.kind).toBe('text')
    expect(l.name).toBe('Texte')
    expect(l.visible).toBe(true)
    expect(l.opacity).toBe(1)
    expect(l.rot).toBe(0)
    if (l.kind === 'text') expect(l.text).toBe('Salut')
    const oldSticker = normalizeLayer({ id: 'y', kind: 'sticker', emoji: '🐱', x: 0.5, y: 0.5, size: 0.2 })
    expect(oldSticker.kind).toBe('sticker')
    expect(oldSticker.name).toBe('Sticker')
  })

  it('normalizeEdit : grain null par défaut, calques normalisés', () => {
    const st = normalizeEdit({ filter: { brightness: 1.2 }, layers: [{ id: 'a', kind: 'text', text: 'Yo', x: 0, y: 0, font: 'Arial', size: 0.1, color: '#fff', bg: '#000', bgOpacity: 0, lineHeight: 1, bold: false, italic: false, align: 'left' }] })
    expect(st.grain).toBeNull()
    expect(st.filter.brightness).toBe(1.2)
    expect(st.filter.contrast).toBe(1)
    expect(st.layers.length).toBe(1)
    expect(st.layers[0].visible).toBe(true)
    expect(normalizeEdit({}).layers).toEqual([])
  })

  it('layerBounds : texte via measure, formes/masque via w/h normalisés', () => {
    const t = newTextLayer('t')
    t.text = 'abcd' // 4 chars * px(0.06*1000=60) * 0.5 = 120
    const b = layerBounds(t, 1000, 500, measure)
    expect(b).toEqual({ x: 100, y: 50, w: 120, h: 75 })
    const sh = newShapeLayer('f', 'arrow')
    expect(layerBounds(sh, 1000, 500, measure)).toEqual({ x: 200, y: 100, w: 300, h: 75 })
    const im = newImageLayer('i', 'z')
    expect(layerBounds(im, 1000, 500, measure)).toEqual({ x: 250, y: 125, w: 500, h: 250 })
  })

  it('hitLayer / topHit : le calque du dessus gagne, invisible ignoré', () => {
    const a = newTextLayer('a')
    const b = newStickerLayer('b', '⭐')
    const layers: Layer[] = [a, b]
    // sticker en (0.4,0.4) taille 0.15*1000=150 -> centre (550, 325) sur 1000x500
    expect(topHit(layers, 550, 325, 1000, 500, measure)).toBe('b')
    expect(topHit(layers, 150, 80, 1000, 500, measure)).toBe('a')
    expect(topHit(layers, 10, 10, 1000, 500, measure)).toBeNull()
    const hidden = patchLayer(layers, 'b', { visible: false })
    expect(topHit(hidden, 550, 325, 1000, 500, measure)).toBeNull()
    expect(hitLayer({ x: 0, y: 0, w: 10, h: 10 }, 10, 10)).toBe(true)
    expect(hitLayer({ x: 0, y: 0, w: 10, h: 10 }, 11, 5)).toBe(false)
  })

  it('snapCoord : bords, centre, Alt ignore, bornes [0, max-size]', () => {
    const tol = SNAP_TOL * 1000 // 20
    expect(snapCoord(5, 100, 1000, false)).toBe(0) // bord gauche
    expect(snapCoord(895, 100, 1000, false)).toBe(900) // bord droit
    expect(snapCoord(445, 100, 1000, false)).toBe(450) // centre (450±20)
    expect(snapCoord(445, 100, 1000, true)).toBe(445) // Alt = pas de snap
    expect(snapCoord(500, 100, 1000, false)).toBe(500)
    expect(snapCoord(-50, 100, 1000, false)).toBe(0)
    expect(snapCoord(2000, 100, 1000, false)).toBe(900)
  })

  it('moveLayer : échange dans les bornes, inchangé sinon', () => {
    const layers = [newTextLayer('a'), newStickerLayer('b', '⭐'), newMaskLayer('c')]
    const up = moveLayer(layers, 'a', 1)
    expect(up.map((l) => l.id)).toEqual(['b', 'a', 'c'])
    expect(moveLayer(layers, 'a', -1).map((l) => l.id)).toEqual(['a', 'b', 'c'])
    expect(moveLayer(layers, 'c', 1).map((l) => l.id)).toEqual(['a', 'b', 'c'])
    expect(moveLayer(layers, 'zz', 1)).toBe(layers)
  })

  it('duplicateLayer / patchLayer : copie nommée, patch immuable qui garde l’id', () => {
    const t = newTextLayer('a')
    const d = duplicateLayer(t, 'b')
    expect(d.id).toBe('b')
    expect(d.name).toBe('Texte copie')
    const patched = patchLayer([t], 'a', { opacity: 0.5, text: 'Hello' })
    expect(patched[0].id).toBe('a')
    expect(patched[0].opacity).toBe(0.5)
    if (patched[0].kind === 'text') expect(patched[0].text).toBe('Hello')
    expect(t.opacity).toBe(1)
  })

  it('layerDims : compatible v1 (texte/sticker) et nouveaux types', () => {
    const t = newTextLayer('a')
    expect(layerDims(t, 1000, (x) => x.length * 10)).toEqual({ w: 150, h: 75 })
    expect(layerDims(newStickerLayer('b', '⭐'), 1000, () => 0)).toEqual({ w: 150, h: 150 })
    expect(layerDims(newShapeLayer('c'), 1000, () => 0)).toEqual({ w: 300, h: 150 })
  })

  it('DEFAULT_EDIT a toujours layers vide et grain null', () => {
    expect(DEFAULT_EDIT.layers).toEqual([])
    expect(DEFAULT_EDIT.grain).toBeNull()
  })
})
