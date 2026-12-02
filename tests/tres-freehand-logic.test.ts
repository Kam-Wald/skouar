// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'

import { strokeOutline } from '../src/apps/tres/freehand'
import { compositeOverWhite, rgbaToHex, shadeVariant } from '../src/apps/tres/colors'
import { drawingToSvg } from '../src/apps/tres/export'
import { addItem, updateItem } from '../src/apps/tres/board'
import { newBoard, type SwatchItem } from '../src/apps/tres/model'
import { addObject, newStroke } from '../src/apps/tres/engine'
import { newDrawing } from '../src/apps/tres/model'

describe('L2 — perfect-freehand : contour du trait à pression', () => {
  it('trait multi-points à pressions variables → polygone fermé cohérent', () => {
    const pts = [
      { x: 0, y: 0, p: 0.2 },
      { x: 50, y: 10, p: 0.9 },
      { x: 100, y: 0, p: 0.4 }
    ]
    const outline = strokeOutline(pts, 10)
    expect(outline.length).toBeGreaterThan(8)
    const xs = outline.map((p) => p.x)
    const ys = outline.map((p) => p.y)
    expect(Math.min(...xs)).toBeLessThanOrEqual(0)
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(100)
    expect(Math.min(...ys)).toBeLessThanOrEqual(10)
    expect(Math.max(...ys)).toBeGreaterThanOrEqual(0)
  })

  it('pression constante (souris) → épaisseur quasi uniforme', () => {
    const pts = [
      { x: 0, y: 0, p: 1 },
      { x: 100, y: 0, p: 1 },
      { x: 200, y: 0, p: 1 }
    ]
    const outline = strokeOutline(pts, 8)
    const top = outline.filter((p) => p.y < 0)
    const widths = top.length > 1 ? Math.abs(top[0].y - 0) : 0
    expect(widths).toBeGreaterThan(2)
    expect(outline.length).toBeGreaterThan(6)
  })

  it('un seul point → contour carré (point rond)', () => {
    const outline = strokeOutline([{ x: 10, y: 10, p: 1 }], 6)
    expect(outline).toHaveLength(4)
  })

  it('export SVG : le trait à pression devient un <path> vectoriel (géométrie conservée)', () => {
    let d = newDrawing('d', 'D', 'l1')
    d = addObject(d, newStroke('s1', 'l1', '#123456', 8, 1, [
      { x: 0, y: 0, p: 0.3 },
      { x: 40, y: 30, p: 1 },
      { x: 80, y: 5, p: 0.5 }
    ]))
    const svg = drawingToSvg(d, true)
    expect(svg).toContain('<path')
    expect(svg).toContain('fill="#123456"')
    expect(svg).not.toContain('<line')
  })
})

describe('L2 — Culori : nuancier sourcé et variantes OKLCH', () => {
  it('compositeOverWhite : alpha 0 → blanc, alpha plein → inchangé, semi → aplati', () => {
    expect(compositeOverWhite(200, 30, 30, 0)).toMatchObject({ r: 255, g: 255, b: 255 })
    expect(compositeOverWhite(200, 30, 30, 255)).toMatchObject({ r: 200, g: 30, b: 30 })
    const semi = compositeOverWhite(0, 0, 0, 128)
    expect(semi.r).toBeGreaterThan(100)
    expect(semi.r).toBeLessThan(160)
    expect(rgbaToHex(255, 0, 128)).toBe('#ff0080')
  })

  it('shadeVariant : « plus claire » monte la clarté, « plus sombre » la baisse, hex sRGB valide', () => {
    const base = '#3b82f6'
    const lighter = shadeVariant(base, 'lighter')
    const darker = shadeVariant(base, 'darker')
    expect(lighter).toMatch(/^#[0-9a-f]{6}$/)
    expect(darker).toMatch(/^#[0-9a-f]{6}$/)
    expect(lighter).not.toBe(base)
    expect(darker).not.toBe(base)
    const lum = (hex: string): number => {
      const r = parseInt(hex.slice(1, 3), 16) / 255
      const g = parseInt(hex.slice(3, 5), 16) / 255
      const b = parseInt(hex.slice(5, 7), 16) / 255
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    expect(lum(lighter)).toBeGreaterThan(lum(base))
    expect(lum(darker)).toBeLessThan(lum(base))
  })

  it('teinte saturée : la variante reste un hex sRGB valide (gamut clampé)', () => {
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#ff00ff']) {
      expect(shadeVariant(hex, 'lighter')).toMatch(/^#[0-9a-f]{6}$/)
      expect(shadeVariant(hex, 'darker')).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('modèle : colorSources parallèle à colors, conservé par updateItem', () => {
    let b = newBoard('b', 'B')
    const sw: SwatchItem = { id: 'sw1', kind: 'swatch', x: 0, y: 0, w: 240, h: 48, rotation: 0, locked: false, groupId: null, colors: ['#112233'] }
    b = addItem(b, sw)
    b = updateItem(b, 'sw1', { colors: ['#112233', '#aabbcc'], colorSources: [null, { mediaId: 'm1', x: 0.5, y: 0.25 }] } as Partial<SwatchItem>)
    const got = b.items.find((i) => i.id === 'sw1') as SwatchItem
    expect(got.colors).toEqual(['#112233', '#aabbcc'])
    expect(got.colorSources?.[1]).toEqual({ mediaId: 'm1', x: 0.5, y: 0.25 })
  })
})
