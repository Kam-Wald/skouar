import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { flattenAnnotated, hexRgb, stampLabel } from '../src/apps/marge/flatten'
import type { MargeAnnot } from '../src/apps/marge/store'

const hexLabel = (s: string): string => `<${Buffer.from(s, 'latin1').toString('hex').toUpperCase()}`


const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function pageContent(bytes: Uint8Array, n: number): Promise<string> {
  const doc = await PDFDocument.load(bytes)
  const page = doc.getPages()[n - 1]
  const c = page.node.Contents()
  if (!c) return ''
  const refs = c instanceof PDFArray ? c.asArray() : [c]
  let out = ''
  for (const r of refs) {
    const s = doc.context.lookup(r)
    if (s instanceof PDFRawStream) {
      const raw = s.getContents()
      const filter = s.dict.get(PDFName.of('Filter'))
      out += filter && String(filter) === '/FlateDecode' ? inflateSync(raw).toString('latin1') : Buffer.from(raw).toString('latin1')
    }
  }
  return out
}

describe('marge — export PDF aplati (logique pure, pdf-lib réel)', () => {
  it('hexRgb + stampLabel (emoji retiré, accents gardés)', () => {
    expect(Math.round(hexRgb('#ffd54a').r * 255)).toBe(255)
    expect(Math.round(hexRgb('#ffd54a').g * 255)).toBe(0xd5)
    expect(Math.round(hexRgb('#ffd54a').b * 255)).toBe(0x4a)
    expect(Math.round(hexRgb('#7ee081').g * 255)).toBe(0xe0)
    expect(stampLabel('✅ Lu')).toBe('Lu')
    expect(stampLabel('⏳ À faire')).toBe('À faire')
  })

  it('flattenAnnotated : incruste hl/texte/cercle/note/tampon/signature dans les bonnes pages', async () => {
    const d = await PDFDocument.create()
    d.addPage([300, 400])
    d.addPage([300, 400])
    const src = await d.save()
    const annots: MargeAnnot[] = [
      { id: '1', docId: 'd', page: 1, type: 'hl', rects: [[20, 300, 100, 14]], color: '#ffd54a', at: 1 },
      { id: '2', docId: 'd', page: 1, type: 'text', x: 20, y: 200, color: '#7ec8ff', text: 'Café à relire', size: 16, at: 2 },
      { id: '3', docId: 'd', page: 2, type: 'circle', x: 50, y: 50, w: 60, h: 30, color: '#ff8a5c', at: 3 },
      { id: '4', docId: 'd', page: 2, type: 'note', x: 100, y: 300, color: '#ffd54a', text: 'note ici', at: 4 },
      { id: '5', docId: 'd', page: 2, type: 'stamp', x: 150, y: 300, color: '#000000', text: '✅ Lu', at: 5 },
      { id: '6', docId: 'd', page: 2, type: 'sign', x: 10, y: 100, w: 40, h: 16, color: '#000', dataUrl: `data:image/png;base64,${PNG_1PX}`, at: 6 }
    ]
    const out = await flattenAnnotated(src, annots)
    const d2 = await PDFDocument.load(out)
    expect(d2.getPageCount()).toBe(2)
    const c1 = await pageContent(out, 1)
    const c2 = await pageContent(out, 2)
    expect(c1).toContain(hexLabel('Caf'))
    expect(c1.length).toBeGreaterThan(10)
    expect(c2).toContain(hexLabel('Lu'))
    expect(c2).toContain(hexLabel('note ici'))
    expect(c2).toContain('Do')
  })

  it('flattenAnnotated : les accents FR sont conservés dans le PDF aplati (WinAnsi, plus jamais « ? »)', async () => {
    const d = await PDFDocument.create()
    d.addPage([300, 400])
    const src = await d.save()
    // police custom fournie mais non embarquable sans fontkit → repli Helvetica, accents conservés
    const fontBytes = new Uint8Array(readFileSync('public/pdfjs/standard_fonts/LiberationSans-Regular.ttf'))
    const out = await flattenAnnotated(src, [{ id: '1', docId: 'd', page: 1, type: 'text', x: 20, y: 200, color: '#000', text: 'Café crème à çü', size: 16, at: 1 }], fontBytes)
    const d2 = await PDFDocument.load(out)
    expect(d2.getPageCount()).toBe(1)
    const c1 = await pageContent(out, 1)
    expect(c1).toContain(hexLabel('Café'))
    expect(c1).toContain('E7FC') // çü en WinAnsi, au milieu du token hex
    expect(c1).not.toContain('?')
  })
})
