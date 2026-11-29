import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { extractPages, insertBlankPage, insertPagesFrom } from '../src/apps/marge/pages'

async function makeDoc(widths: number[]): Promise<Uint8Array> {
  const d = await PDFDocument.create()
  for (const w of widths) d.addPage([w, 100])
  return d.save()
}

async function widthsOf(bytes: Uint8Array): Promise<number[]> {
  const d = await PDFDocument.load(bytes)
  return d.getPages().map((p) => p.getSize().width)
}

describe('marge — opérations sur les pages (logique pure, pdf-lib réel)', () => {
  it('extractPages : extrait et réordonne (l’ordre de keep est conservé)', async () => {
    const r = await extractPages(await makeDoc([100, 200, 300, 400]), [3, 1])
    expect(r.pages).toBe(2)
    expect(await widthsOf(r.bytes)).toEqual([300, 100])
  })

  it('extractPages : rotation définitive page par page (rotateFor)', async () => {
    const r = await extractPages(await makeDoc([100, 200, 300]), [1, 2, 3], (p) => (p === 2 ? 90 : undefined))
    expect(r.pages).toBe(3)
    const d = await PDFDocument.load(r.bytes)
    expect(d.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 0])
  })

  it('insertBlankPage : insère une page A4 (595×842) après la page N', async () => {
    const r = await insertBlankPage(await makeDoc([100, 200, 300]), 1)
    expect(r.pages).toBe(4)
    const d = await PDFDocument.load(r.bytes)
    const sizes = d.getPages().map((p) => p.getSize())
    expect(sizes[0].width).toBe(100)
    expect(sizes[1].width).toBe(595)
    expect(sizes[1].height).toBe(842)
    expect(sizes[2].width).toBe(200)
    expect(sizes[3].width).toBe(300)
  })

  it('insertPagesFrom : insère les pages d’un autre document après la page choisie', async () => {
    const r = await insertPagesFrom(await makeDoc([100, 200, 300]), await makeDoc([50, 60, 70]), [2, 3], 1)
    expect(r.pages).toBe(5)
    expect(await widthsOf(r.bytes)).toEqual([100, 60, 70, 200, 300])
  })

  it('insertPagesFrom : afterPage est borné (0 = début, > n = fin)', async () => {
    const a = await makeDoc([100, 200])
    const b = await makeDoc([50])
    expect(await widthsOf((await insertPagesFrom(a, b, [1], 0)).bytes)).toEqual([50, 100, 200])
    expect(await widthsOf((await insertPagesFrom(a, b, [1], 99)).bytes)).toEqual([100, 200, 50])
  })
})
