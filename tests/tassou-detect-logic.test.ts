import { describe, it, expect } from 'vitest'
import { detectBuffer } from '../src/apps/tassou/detect'

const u8 = (...b: number[]): Uint8Array => new Uint8Array(b)
const txt = (s: string): Uint8Array => new TextEncoder().encode(s)

describe('Tassou — détection par signature', () => {
  it('détecte les images courantes', () => {
    expect(detectBuffer('a.png', '', u8(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3)).format).toBe('png')
    expect(detectBuffer('a.jpg', '', u8(0xff, 0xd8, 0xff, 0xe0, 0, 0)).format).toBe('jpeg')
    expect(detectBuffer('a.gif', '', txt('GIF89a......')).format).toBe('gif')
    const webp = txt('RIFF....WEBPVP8 ....')
    expect(detectBuffer('a.webp', '', webp).format).toBe('webp')
    const wav = txt('RIFF....WAVEfmt ....')
    expect(detectBuffer('a.wav', '', wav).format).toBe('wav')
    expect(detectBuffer('a.bmp', '', txt('BM......')).format).toBe('bmp')
  })

  it('détecte PNG malgré une extension .jpg (mismatch)', () => {
    const d = detectBuffer('photo.jpg', 'image/jpeg', u8(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0))
    expect(d.format).toBe('png')
    expect(d.status).toBe('extension-mismatch')
    expect(d.detail).toContain('.jpg')
  })

  it('détecte les formats conteneur (ftyp) : heic, avif, m4a', () => {
    const ftyp = (brand: string): Uint8Array => {
      const b = txt(`....ftyp${brand}....`)
      return b
    }
    expect(detectBuffer('a.heic', '', ftyp('heic')).format).toBe('heic')
    expect(detectBuffer('a.avif', '', ftyp('avif')).format).toBe('avif')
    expect(detectBuffer('a.m4a', '', ftyp('M4A ')).format).toBe('m4a')
  })

  it('détecte audio, documents et archives', () => {
    expect(detectBuffer('a.mp3', '', u8(0xff, 0xfb, 0x90, 0x00)).format).toBe('mp3')
    expect(detectBuffer('a.mp3', '', txt('ID3....')).format).toBe('mp3')
    expect(detectBuffer('a.ogg', '', txt('OggS....OpusHead....')).format).toBe('ogg')
    expect(detectBuffer('a.flac', '', txt('fLaC....')).format).toBe('flac')
    expect(detectBuffer('a.pdf', '', txt('%PDF-1.7....')).format).toBe('pdf')
    expect(detectBuffer('a.zip', '', u8(0x50, 0x4b, 0x03, 0x04, 1, 2)).format).toBe('zip')
    expect(detectBuffer('a.gz', '', u8(0x1f, 0x8b, 8, 0)).format).toBe('gz')
    expect(detectBuffer('a.tgz', '', u8(0x1f, 0x8b, 8, 0)).format).toBe('gz')
    const tar = new Uint8Array(512)
    tar.set(txt('ustar'), 257)
    expect(detectBuffer('a.tar', '', tar).format).toBe('tar')
  })

  it('refuse RAR, DOCX et ODT avec un message clair', () => {
    const rar = detectBuffer('a.rar', '', txt('Rar!\x1a\x07\x01\x00....'))
    expect(rar.status).toBe('refused')
    expect(rar.detail).toContain('RAR')
    const docx = detectBuffer('a.docx', '', u8(0x50, 0x4b, 0x03, 0x04, 1))
    expect(docx.status).toBe('refused')
    expect(docx.detail).toContain('DOCX')
  })

  it('valide les formats texte par le contenu', () => {
    expect(detectBuffer('a.json', '', txt('{"a":1,"b":[2,3]}')).format).toBe('json')
    expect(detectBuffer('a.csv', '', txt('id;nom\n1;Alice\n2;Bob\n')).format).toBe('csv')
    expect(detectBuffer('a.md', '', txt('# Titre\n\n- item\n- autre\n')).format).toBe('md')
    expect(detectBuffer('a.html', '', txt('<!doctype html><html><body><p>hi</p></body></html>')).format).toBe('html')
    expect(detectBuffer('a.svg', '', txt('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).format).toBe('svg')
    expect(detectBuffer('a.txt', '', txt('bonjour le monde')).format).toBe('txt')
  })

  it('signale fichier vide et format inconnu', () => {
    expect(detectBuffer('a.bin', '', u8()).status).toBe('corrupt')
    expect(detectBuffer('a.bin', '', u8(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16)).status).toBe('unknown')
  })
})
