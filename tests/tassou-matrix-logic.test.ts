import { describe, it, expect } from 'vitest'
import { detectBuffer } from '../src/apps/tassou/detect'
import { DEFAULT_CAPS, findTarget, matrixFor, type Caps } from '../src/apps/tassou/matrix'
import { BUILTIN_PROFILES, profileAppliesTo, USE_CASES } from '../src/apps/tassou/profiles'

const u8 = (...b: number[]): Uint8Array => new Uint8Array(b)
const png = u8(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0)
const jpeg = u8(0xff, 0xd8, 0xff, 0xe0, 0, 0)

describe('Tassou — matrice unique des cibles', () => {
  it('JPEG → PNG/WebP + recompress JPEG', () => {
    const d = detectBuffer('a.jpg', '', jpeg)
    const m = matrixFor(d)
    expect(m.targets.map((t) => t.id).sort()).toEqual(['png', 'webp'])
    expect(m.source?.recompress?.id).toBe('jpeg')
  })

  it('PNG → JPEG (aplatissement annoncé) ou WebP (transparence gardée)', () => {
    const m = matrixFor(detectBuffer('a.png', '', png))
    const j = findTarget(m.source, 'jpeg')!
    const w = findTarget(m.source, 'webp')!
    expect(j.announcements.join(' ')).toContain('Transparence')
    expect(j.lossy).toBe(true)
    expect(w.keepsAlpha).toBe(true)
    expect(w.sizeTarget).toBe(true)
  })

  it('GIF → annonce « première image » sur toutes les cibles', () => {
    const m = matrixFor(detectBuffer('a.gif', '', new TextEncoder().encode('GIF89a......')))
    expect(m.targets.length).toBe(3)
    for (const t of m.targets) expect(t.announcements.join(' ')).toContain('animation')
  })

  it('les capacités de l’appareil retirent les cibles indisponibles', () => {
    const caps: Caps = { ...DEFAULT_CAPS, mp3Encode: false, avifDecode: false, heicDecode: false, webpEncode: true, compressionStream: true }
    const mp3 = matrixFor(detectBuffer('a.mp3', '', u8(0xff, 0xfb, 0x90, 0)), caps)
    expect(mp3.targets.map((t) => t.id)).toContain('wav')
    expect(mp3.targets.map((t) => t.id)).not.toContain('mp3')
    expect(mp3.unavailable.join(' ')).toContain('MP3')
    const avif = matrixFor(detectBuffer('a.avif', '', new TextEncoder().encode('....ftypavif....')), caps)
    expect(avif.targets).toHaveLength(0)
    expect(avif.unavailable.join(' ')).toContain('AVIF')
  })

  it('documents et archives : cibles conformes au CDC', () => {
    expect(matrixFor(detectBuffer('a.pdf', '', new TextEncoder().encode('%PDF-1.4 ...'))).targets.map((t) => t.id).sort()).toEqual(['jpeg', 'png'])
    expect(matrixFor(detectBuffer('a.csv', '', new TextEncoder().encode('a;b\n1;2\n'))).targets.map((t) => t.id)).toEqual(['json'])
    expect(matrixFor(detectBuffer('a.json', '', new TextEncoder().encode('{"a":1}'))).targets.map((t) => t.id)).toEqual(['csv'])
    expect(matrixFor(detectBuffer('a.zip', '', u8(0x50, 0x4b, 0x03, 0x04, 0))).targets.map((t) => t.id)).toEqual(['zip', 'zip-contents'])
    expect(matrixFor(detectBuffer('a.rar', '', new TextEncoder().encode('Rar!...'))).source).toBeNull()
  })

  it('profils intégrés : 5 profils, chacun applicable à sa catégorie', () => {
    expect(BUILTIN_PROFILES).toHaveLength(5)
    const ids = BUILTIN_PROFILES.map((p) => p.id)
    expect(ids).toEqual(['web', 'email', 'archive-skouar', 'audio-leger', 'karneto'])
    expect(profileAppliesTo(BUILTIN_PROFILES[0], detectBuffer('a.png', '', png))).toBe(true)
    expect(profileAppliesTo(BUILTIN_PROFILES[0], detectBuffer('a.mp3', '', u8(0xff, 0xfb, 0x90, 0)))).toBe(false)
    expect(profileAppliesTo(BUILTIN_PROFILES[3], detectBuffer('a.wav', '', new TextEncoder().encode('RIFF....WAVE....')))).toBe(true)
    expect(USE_CASES).toHaveLength(4)
  })
})
