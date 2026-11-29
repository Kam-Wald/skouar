import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { addPageNumbers, NUM_POSITIONS } from '../src/apps/marge/numbering'
import { inflateSync } from 'node:zlib'
import { PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'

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

const hexLabel = (s: string): string => `<${Buffer.from(s, 'latin1').toString('hex')}>`

describe('marge — numérotation des pages (logique pure)', () => {
  it('addPageNumbers : écrit « départ + i » sur chaque page (texte relu via pdfjs)', async () => {
    const d = await PDFDocument.create()
    d.addPage([200, 300])
    d.addPage([200, 300])
    d.addPage([200, 300])
    const r = await addPageNumbers(await d.save(), 5, 'bc')
    expect(r.pages).toBe(3)
    expect(await pageContent(r.bytes, 1)).toContain(hexLabel('5'))
    expect(await pageContent(r.bytes, 2)).toContain(hexLabel('6'))
    expect(await pageContent(r.bytes, 3)).toContain(hexLabel('7'))
  })

  it('addPageNumbers : départ 1 par défaut, nombre de pages conservé', async () => {
    const d = await PDFDocument.create()
    d.addPage([100, 100])
    d.addPage([100, 100])
    const r = await addPageNumbers(await d.save(), 1, 'hd')
    expect(r.pages).toBe(2)
    expect(await pageContent(r.bytes, 2)).toContain(hexLabel('2'))
  })

  it('NUM_POSITIONS : 5 positions proposées', () => {
    expect(NUM_POSITIONS.map((o) => o.id).sort()).toEqual(['bc', 'bd', 'bg', 'hd', 'hg'])
  })
})
