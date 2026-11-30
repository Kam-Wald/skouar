import { describe, it, expect } from 'vitest'
import {
  FILTER_SLIDERS,
  DEFAULT_FILTERS,
  GRAIN_PRESETS,
  DEFAULT_GRAIN,
  mulberry32,
  lumaStats,
  autoFilter,
  clampN,
  presetKey,
  addUserPreset,
  outDims,
  DEFAULT_EDIT,
  type FilterParams,
  type UserPreset
} from '../src/apps/skeud/logic'

describe('skeud SK4 — logique pure Filtres & Cadres (CDC §7.B–C)', () => {
  it('FILTER_SLIDERS : 10 réglages, clés = clés de FilterParams, défauts cohérents', () => {
    expect(FILTER_SLIDERS.length).toBe(10)
    const keys = FILTER_SLIDERS.map((s) => s.key)
    expect(new Set(keys).size).toBe(10)
    for (const s of FILTER_SLIDERS) {
      expect(typeof DEFAULT_FILTERS[s.key]).toBe('number')
      expect(DEFAULT_FILTERS[s.key]).toBeGreaterThanOrEqual(s.min)
      expect(DEFAULT_FILTERS[s.key]).toBeLessThanOrEqual(s.max)
    }
    expect(keys).toContain('brightness')
    expect(keys).toContain('sharpen')
  })

  it('GRAIN_PRESETS : 10 presets, ids uniques, params bornés 0..1', () => {
    expect(GRAIN_PRESETS.length).toBe(10)
    const ids = GRAIN_PRESETS.map((g) => g.id)
    expect(new Set(ids).size).toBe(10)
    for (const g of GRAIN_PRESETS) {
      for (const v of Object.values(g.grain)) {
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
      expect(Object.values(g.grain).some((v) => v > 0)).toBe(true)
    }
    expect(DEFAULT_GRAIN).toEqual({ amount: 0, dust: 0, scratch: 0, halation: 0, vhs: 0 })
  })

  it('mulberry32 : déterministe et dans [0,1)', () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    const seqA = [a(), a(), a()]
    const seqB = [b(), b(), b()]
    expect(seqA).toEqual(seqB)
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
    expect(mulberry32(1)()).not.toBe(mulberry32(2)())
  })

  it('lumaStats : ignore alpha < 128, moyenne et écart-type corrects', () => {
    const px = new Uint8ClampedArray([
      0, 0, 0, 255, // luma 0
      255, 255, 255, 255, // luma 255
      10, 10, 10, 0 // transparent -> ignoré
    ])
    const { mean, std } = lumaStats(px)
    expect(mean).toBeCloseTo(127.5, 5)
    expect(std).toBeCloseTo(127.5, 5)
    expect(lumaStats(new Uint8ClampedArray(4))).toEqual({ mean: 128, std: 0 })
  })

  it('autoFilter : image noire -> luminosité max bornée, image blanche -> min bornée, gris uni -> contraste boosté', () => {
    const black = new Uint8ClampedArray(4 * 100).fill(0)
    for (let i = 3; i < black.length; i += 4) black[i] = 255
    const fB = autoFilter(black)
    expect(fB.brightness).toBe(1.8)
    expect(fB.contrast).toBe(1.6)

    const white = new Uint8ClampedArray(4 * 100).fill(255)
    const fW = autoFilter(white)
    expect(fW.brightness).toBe(0.6)

    const gray = new Uint8ClampedArray(4 * 100)
    for (let i = 0; i < gray.length; i += 4) {
      gray[i] = 128
      gray[i + 1] = 128
      gray[i + 2] = 128
      gray[i + 3] = 255
    }
    const fG = autoFilter(gray)
    expect(fG.brightness).toBe(1)
    expect(fG.contrast).toBe(1.6)
    expect(fG.saturation).toBe(DEFAULT_FILTERS.saturation)
  })

  it('clampN : borne des deux côtés', () => {
    expect(clampN(5, 0, 10)).toBe(5)
    expect(clampN(-5, 0, 10)).toBe(0)
    expect(clampN(50, 0, 10)).toBe(10)
  })

  it('presetKey : stable, ordre des clés fixe, sensible aux valeurs', () => {
    const f1: FilterParams = { ...DEFAULT_FILTERS, brightness: 1.2 }
    const f2: FilterParams = { ...DEFAULT_FILTERS, brightness: 1.2, contrast: 1.5 }
    expect(presetKey(f1)).toBe(presetKey({ ...f1 }))
    expect(presetKey(f1)).not.toBe(presetKey({ ...DEFAULT_FILTERS, brightness: 1.3 }))
    expect(presetKey(f1)).not.toBe(presetKey(f2))
    expect(presetKey(DEFAULT_FILTERS)).toContain('brightness=1')
  })

  it('addUserPreset : ajoute en tête, dédoublonne par label ou par combinaison, borne à max', () => {
    const f: FilterParams = { ...DEFAULT_FILTERS, sepia: 0.5 }
    let list: UserPreset[] = []
    list = addUserPreset(list, 'p1', 'Nuit', f)
    expect(list.length).toBe(1)
    expect(list[0].label).toBe('Nuit')
    list = addUserPreset(list, 'p2', 'Nuit', { ...DEFAULT_FILTERS, sepia: 0.9 })
    expect(list.length).toBe(1)
    expect(list[0].id).toBe('p2')
    list = addUserPreset(list, 'p3', 'Jour', f)
    expect(list.length).toBe(2)
    expect(list[0].label).toBe('Jour')
    list = addUserPreset(list, 'p4', '  ', f)
    expect(list.length).toBe(2)
    expect(list[0].label).toBe('Preset')
    for (let i = 0; i < 30; i++) list = addUserPreset(list, `x${i}`, `P${i}`, { ...DEFAULT_FILTERS, hue: i })
    expect(list.length).toBe(20)
  })

  it('grain ne change pas les dimensions de sortie', () => {
    const st = { ...DEFAULT_EDIT, grain: { ...GRAIN_PRESETS[0].grain } }
    expect(outDims(800, 600, st)).toEqual(outDims(800, 600, DEFAULT_EDIT))
    expect(DEFAULT_EDIT.grain).toBeNull()
  })
})
