import { PDFDocument, degrees } from 'pdf-lib'

export interface PageOpResult {
  bytes: Uint8Array
  pages: number
}

const range1 = (a: number, b: number): number[] => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i)

async function copyInto(out: PDFDocument, srcBytes: Uint8Array, keep1: number[], rotateFor?: (p1: number) => number | undefined): Promise<void> {
  const src = await PDFDocument.load(srcBytes)
  const n = src.getPageCount()
  const keep = keep1.filter((p) => p >= 1 && p <= n)
  const copied = await out.copyPages(src, keep.map((p) => p - 1))
  copied.forEach((p, i) => {
    const rot = rotateFor?.(keep[i])
    if (rot) p.setRotation(degrees(((rot % 360) + 360) % 360))
    out.addPage(p)
  })
}

export async function extractPages(srcBytes: Uint8Array, keep1: number[], rotateFor?: (p1: number) => number | undefined): Promise<PageOpResult> {
  const out = await PDFDocument.create()
  await copyInto(out, srcBytes, keep1, rotateFor)
  const bytes = await out.save()
  return { bytes, pages: out.getPageCount() }
}

export async function insertPagesFrom(srcBytes: Uint8Array, otherBytes: Uint8Array, otherKeep1: number[], afterPage: number): Promise<PageOpResult> {
  const n = (await PDFDocument.load(srcBytes)).getPageCount()
  const at = Math.max(0, Math.min(afterPage, n))
  const out = await PDFDocument.create()
  await copyInto(out, srcBytes, range1(1, at))
  await copyInto(out, otherBytes, otherKeep1)
  await copyInto(out, srcBytes, range1(at + 1, n))
  const bytes = await out.save()
  return { bytes, pages: out.getPageCount() }
}

export async function insertBlankPage(srcBytes: Uint8Array, afterPage: number, w = 595, h = 842): Promise<PageOpResult> {
  const n = (await PDFDocument.load(srcBytes)).getPageCount()
  const at = Math.max(0, Math.min(afterPage, n))
  const out = await PDFDocument.create()
  await copyInto(out, srcBytes, range1(1, at))
  out.addPage([w, h])
  await copyInto(out, srcBytes, range1(at + 1, n))
  const bytes = await out.save()
  return { bytes, pages: out.getPageCount() }
}
