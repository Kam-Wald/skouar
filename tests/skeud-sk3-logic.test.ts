import { describe, it, expect } from 'vitest'
import {
  SOCIAL_PRESETS,
  parseHex,
  hexOf,
  colorDist,
  lineAngleDeg,
  clampFine,
  eraseMask,
  fineBounds,
  outDims,
  DEFAULT_EDIT,
  DEFAULT_FRAME
} from '../src/apps/skeud/logic'

describe('skeud SK3 — logique pure Ajuster (CDC §7.A)', () => {
  it('SOCIAL_PRESETS : 6 presets nommés, ratios positifs et conformes', () => {
    expect(SOCIAL_PRESETS.length).toBe(6)
    const labels = SOCIAL_PRESETS.map((s) => s.label)
    expect(labels).toContain('Couverture Facebook')
    expect(labels).toContain('Bannière X / Twitter')
    expect(labels).toContain('Pinterest 2:3')
    expect(labels).toContain('Miniature YouTube')
    expect(labels).toContain('Publication LinkedIn')
    expect(labels).toContain('Story / Réel 9:16')
    const by = (l: string): number => SOCIAL_PRESETS.find((s) => s.label === l)!.ratio
    expect(by('Couverture Facebook')).toBeCloseTo(851 / 315, 10)
    expect(by('Bannière X / Twitter')).toBeCloseTo(3, 10)
    expect(by('Pinterest 2:3')).toBeCloseTo(2 / 3, 10)
    expect(by('Miniature YouTube')).toBeCloseTo(16 / 9, 10)
    expect(by('Publication LinkedIn')).toBeCloseTo(1200 / 627, 10)
    expect(by('Story / Réel 9:16')).toBeCloseTo(9 / 16, 10)
    for (const s of SOCIAL_PRESETS) expect(s.ratio).toBeGreaterThan(0)
  })

  it('parseHex : accepte #rrggbb et rrggbb, rejette le reste', () => {
    expect(parseHex('#ff8800')).toEqual([255, 136, 0])
    expect(parseHex('FF8800')).toEqual([255, 136, 0])
    expect(parseHex('  #00ff00 ')).toEqual([0, 255, 0])
    expect(parseHex('#fff')).toBeNull()
    expect(parseHex('#ff88')).toBeNull()
    expect(parseHex('zzzzzz')).toBeNull()
    expect(parseHex('')).toBeNull()
  })

  it('hexOf : formate et borne les valeurs', () => {
    expect(hexOf(255, 136, 0)).toBe('#ff8800')
    expect(hexOf(0, 0, 0)).toBe('#000000')
    expect(hexOf(300, -5, 12.4)).toBe('#ff000c')
  })

  it('colorDist : 0 si identique, ~441.7 pour noir vs blanc', () => {
    expect(colorDist([10, 20, 30], 10, 20, 30)).toBe(0)
    expect(colorDist([0, 0, 0], 255, 255, 255)).toBeCloseTo(Math.sqrt(3) * 255, 5)
    expect(colorDist([255, 0, 0], 0, 0, 0)).toBe(255)
  })

  it('lineAngleDeg : angles cardinaux et diagonale', () => {
    expect(lineAngleDeg(0, 0, 100, 0)).toBeCloseTo(0, 10)
    expect(lineAngleDeg(0, 0, 0, 100)).toBeCloseTo(90, 10)
    expect(lineAngleDeg(0, 0, 0, -100)).toBeCloseTo(-90, 10)
    expect(lineAngleDeg(0, 0, 100, 50)).toBeCloseTo(26.565, 2)
    expect(lineAngleDeg(50, 50, 0, 50)).toBeCloseTo(180, 10)
  })

  it('clampFine : borné à ±45°', () => {
    expect(clampFine(60)).toBe(45)
    expect(clampFine(-60)).toBe(-45)
    expect(clampFine(12.3)).toBe(12.3)
    expect(clampFine(0)).toBe(0)
    expect(clampFine(-45)).toBe(-45)
  })

  it('eraseMask : efface (alpha 0) les pixels dans la tolérance de la cible', () => {
    const w = 2
    const h = 2
    const data = new Uint8ClampedArray([
      10, 10, 10, 255, // cible exacte
      200, 200, 200, 255, // loin
      12, 8, 10, 255, // proche (dist ~2.83)
      10, 10, 10, 255 // cible exacte
    ])
    const n = eraseMask(data, w, h, 10, 10, 10, 5)
    expect(n).toBe(3)
    expect(data[3]).toBe(0)
    expect(data[7]).toBe(255)
    expect(data[11]).toBe(0)
    expect(data[15]).toBe(0)
    const d2 = new Uint8ClampedArray([10, 10, 10, 255, 11, 10, 10, 255, 10, 10, 10, 255, 10, 10, 10, 255])
    expect(eraseMask(d2, 2, 2, 10, 10, 10, 0)).toBe(3)
    expect(d2[7]).toBe(255)
  })

  it('fineBounds : 0° = identité, 90° = swap, 45° = diagonale', () => {
    expect(fineBounds(800, 600, 0)).toEqual({ w: 800, h: 600 })
    expect(fineBounds(800, 600, 90)).toEqual({ w: 600, h: 800 })
    expect(fineBounds(800, 600, -90)).toEqual({ w: 600, h: 800 })
    expect(fineBounds(100, 100, 45)).toEqual({ w: 141, h: 141 })
    expect(fineBounds(800, 600, 10).w).toBe(Math.round(800 * Math.cos((10 * Math.PI) / 180) + 600 * Math.sin((10 * Math.PI) / 180)))
  })

  it('outDims : intègre fineRot, rotation 90 et redimension', () => {
    const st = (o: Partial<typeof DEFAULT_EDIT>): typeof DEFAULT_EDIT => ({ ...DEFAULT_EDIT, filter: { ...DEFAULT_EDIT.filter }, frame: { ...DEFAULT_EDIT.frame }, ...o })
    expect(outDims(800, 600, st({}))).toEqual({ w: 800, h: 600 })
    expect(outDims(800, 600, st({ fineRot: 90 }))).toEqual({ w: 600, h: 800 })
    expect(outDims(800, 600, st({ rot: 90 }))).toEqual({ w: 600, h: 800 })
    expect(outDims(800, 600, st({ crop: { x: 0, y: 0, w: 400, h: 600 } }))).toEqual({ w: 400, h: 600 })
    expect(outDims(800, 600, st({ size: { w: 400, h: 300 } }))).toEqual({ w: 400, h: 300 })
    expect(outDims(800, 600, st({ rot: 90, size: { w: 400, h: 533 } }))).toEqual({ w: 400, h: 533 })
    const fb = outDims(800, 600, st({ fineRot: 10 }))
    expect(fb.w).toBe(fineBounds(800, 600, 10).w)
    expect(fb.h).toBe(fineBounds(800, 600, 10).h)
    const framed = outDims(100, 100, st({ frame: { ...DEFAULT_FRAME, mat: true, matSize: 10 } }))
    expect(framed).toEqual({ w: 120, h: 120 })
  })
})
