import { describe, it, expect } from 'vitest'
import { parseExif } from '../src/apps/tassou/exif'
import { cleanBaseName, outputName } from '../src/apps/tassou/naming'
import { searchSizeTarget, DEFAULT_MAX_TRIALS } from '../src/apps/tassou/sizetarget'
import { svgOutputSize, MAX_PIXELS } from '../src/apps/tassou/images'

const jpegWithExif = (orientation: number, withGps: boolean): Uint8Array => {
  const tiff = new Uint8Array(8 + 2 + (withGps ? 2 : 1) * 12 + 4)
  tiff[0] = 0x49
  tiff[1] = 0x49
  tiff[2] = 42
  new DataView(tiff.buffer).setUint32(4, 8, true)
  const n = withGps ? 2 : 1
  new DataView(tiff.buffer).setUint16(8, n, true)
  let e = 10
  new DataView(tiff.buffer).setUint16(e, 0x0112, true)
  new DataView(tiff.buffer).setUint16(e + 2, 3, true)
  new DataView(tiff.buffer).setUint32(e + 4, 1, true)
  new DataView(tiff.buffer).setUint16(e + 8, orientation, true)
  if (withGps) {
    e += 12
    new DataView(tiff.buffer).setUint16(e, 0x8825, true)
    new DataView(tiff.buffer).setUint16(e + 2, 4, true)
    new DataView(tiff.buffer).setUint32(e + 4, 1, true)
    new DataView(tiff.buffer).setUint32(e + 8, 0, true)
  }
  const exifSeg = new Uint8Array(6 + tiff.length)
  exifSeg.set(new TextEncoder().encode('Exif\0\0'), 0)
  exifSeg.set(tiff, 6)
  const app1 = new Uint8Array(4 + exifSeg.length)
  app1[0] = 0xff
  app1[1] = 0xe1
  new DataView(app1.buffer).setUint16(2, app1.length - 2 + 2, true)
  app1.set(exifSeg, 4)
  const jpeg = new Uint8Array(2 + app1.length)
  jpeg[0] = 0xff
  jpeg[1] = 0xd8
  jpeg.set(app1, 2)
  return jpeg
}

describe('Tassou — EXIF (pur)', () => {
  it('lit l’orientation et la présence GPS', () => {
    expect(parseExif(jpegWithExif(6, true)).orientation).toBe(6)
    expect(parseExif(jpegWithExif(1, true)).hasGps).toBe(true)
    expect(parseExif(jpegWithExif(1, false)).hasGps).toBe(false)
  })
  it('hors JPEG : orientation neutre', () => {
    expect(parseExif(new Uint8Array([0x89, 0x50, 0x4e, 0x47])).orientation).toBe(1)
  })
})

describe('Tassou — nommage des sorties (pur)', () => {
  it('nettoie le nom et applique l’extension réelle', () => {
    expect(outputName('Ma photo!.PNG', 'webp', {})).toBe('Ma photo!.webp')
    expect(outputName('a/b\\c:d?.jpg', 'png', {})).toBe('a-b-c-d-.png')
  })
  it('préfixe/suffixe + numérotation déterministe sur collision', () => {
    const taken = new Set(['photo-tassou.jpg', 'photo-tassou-2.jpg'])
    expect(outputName('photo.png', 'jpg', { suffix: 'tassou', numbering: true, taken })).toBe('photo-tassou-3.jpg')
    expect(cleanBaseName('...')).toBe('conversion')
  })
})

describe('Tassou — taille cible par recherche binaire (pur)', () => {
  const mk = (sizeFor: (q: number) => number) => async (q: number): Promise<Blob> => new Blob([new Uint8Array(sizeFor(q))])
  it('retourne une sortie sous la limite quand c’est atteignable', async () => {
    const r = await searchSizeTarget(500, mk((q) => Math.round(1000 * q)))
    expect(r.reached).toBe(true)
    expect(r.blob.size).toBeLessThan(500)
    expect(r.trials).toBeLessThanOrEqual(DEFAULT_MAX_TRIALS)
  })
  it('garde la meilleure tentative et signale l’écart sinon', async () => {
    const r = await searchSizeTarget(10, mk((q) => Math.round(1000 * q + 500)))
    expect(r.reached).toBe(false)
    expect(r.blob.size).toBeGreaterThanOrEqual(500)
    expect(r.trials).toBeLessThanOrEqual(DEFAULT_MAX_TRIALS)
  })
  it('respecte strictement la limite « moins de »', async () => {
    const r = await searchSizeTarget(1000, mk((q) => Math.round(2000 * q)))
    if (r.reached) expect(r.blob.size).toBeLessThan(1000)
  })
})

describe('Tassou — dimensions de sortie SVG (pur)', () => {
  it('presets pixels depuis la largeur', () => {
    expect(svgOutputSize('<svg width="800" height="600" viewBox="0 0 800 600"/>', 'px1280')).toEqual({ width: 1280, height: 960 })
  })
  it('150/300 dpi depuis une taille physique en mm', () => {
    const s150 = svgOutputSize('<svg width="210mm" height="297mm" viewBox="0 0 210 297"/>', 'print150')
    expect(Math.round(s150.width)).toBe(Math.round((210 / 25.4) * 150))
    const s300 = svgOutputSize('<svg width="210mm" height="297mm" viewBox="0 0 210 297"/>', 'print300')
    expect(s300.width).toBeCloseTo(s150.width * 2, 0)
  })
  it('applique la limite de pixels avant allocation', () => {
    const s = svgOutputSize('<svg width="20000" height="20000" viewBox="0 0 20000 20000"/>', 'px2560')
    expect(s.width * s.height).toBeLessThanOrEqual(MAX_PIXELS)
  })
})
