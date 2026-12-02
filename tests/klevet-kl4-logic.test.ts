// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { centerExtract, mixPreview, previewWindow } from '../src/apps/klevet/separate'

describe('Klevet KL4 — séparation voix/accompagnement (extraction du centre, stéréo)', () => {
  const stereo = (): Float32Array[] => {
    // voix centrée (identique L/R) + accompagnement décalé
    const n = 1000
    const l = new Float32Array(n)
    const r = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      l[i] = 0.4 + 0.1 * Math.sin(i / 5)
      r[i] = 0.4 - 0.1 * Math.sin(i / 5)
    }
    return [l, r]
  }

  it('mono → non séparable (null)', () => {
    expect(centerExtract([new Float32Array(100)])).toBeNull()
    expect(centerExtract([])).toBeNull()
  })

  it('voix = (L+R)/2, accompagnement = (L−R)/2', () => {
    const [l, r] = stereo()
    const sep = centerExtract([l, r])!
    expect(sep.frames).toBe(1000)
    expect(sep.voice[0][100]).toBeCloseTo(0.4, 5)
    expect(sep.accomp[0][100]).toBeCloseTo(0.1 * Math.sin(100 / 5), 5)
    // reconstruction : voix + accomp = original
    expect(sep.voice[0][100] + sep.accomp[0][100]).toBeCloseTo(l[100], 5)
    expect(sep.voice[1][100]).toBeCloseTo(sep.voice[0][100], 10)
  })

  it('mixPreview : original / voix seule / accompagnement seul / mix', () => {
    const orig = stereo()
    const sep = centerExtract(orig)!
    const o = mixPreview(orig, sep.voice, sep.accomp, 'original')
    expect(o[0][100]).toBeCloseTo(orig[0][100], 10)
    const v = mixPreview(orig, sep.voice, sep.accomp, 'voice')
    expect(v[0][100]).toBeCloseTo(0.4, 5)
    const a = mixPreview(orig, sep.voice, sep.accomp, 'accomp')
    expect(a[0][100]).toBeCloseTo(0.1 * Math.sin(100 / 5), 5)
    const m = mixPreview(orig, sep.voice, sep.accomp, 'mix')
    expect(m[0][100]).toBeCloseTo(orig[0][100], 5)
    // sans séparation dispo → original renvoyé
    expect(mixPreview(orig, null, null, 'voice')[0][100]).toBeCloseTo(orig[0][100], 10)
  })

  it('previewWindow limite la durée de l’aperçu', () => {
    const ch = [new Float32Array(44100 * 120)]
    const w = previewWindow(ch, 44100, 60)
    expect(w[0].length).toBe(44100 * 60)
  })
})
