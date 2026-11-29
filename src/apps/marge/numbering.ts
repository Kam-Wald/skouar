import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { PageOpResult } from './pages'

export type NumPos = 'hg' | 'hd' | 'bc' | 'bg' | 'bd'

export const NUM_POSITIONS: { id: NumPos; label: string }[] = [
  { id: 'hg', label: 'haut gauche' },
  { id: 'hd', label: 'haut droite' },
  { id: 'bc', label: 'bas centré' },
  { id: 'bg', label: 'bas gauche' },
  { id: 'bd', label: 'bas droite' }
]

export async function addPageNumbers(srcBytes: Uint8Array, start: number, pos: NumPos, size = 10): Promise<PageOpResult> {
  const doc = await PDFDocument.load(srcBytes)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const pages = doc.getPages()
  pages.forEach((p, i) => {
    const { width, height } = p.getSize()
    const label = String(start + i)
    const tw = font.widthOfTextAtSize(label, size)
    let x = width / 2 - tw / 2
    let y = 12
    if (pos === 'hg') {
      x = 12
      y = height - size - 10
    } else if (pos === 'hd') {
      x = width - tw - 12
      y = height - size - 10
    } else if (pos === 'bg') {
      x = 12
      y = 12
    } else if (pos === 'bd') {
      x = width - tw - 12
      y = 12
    }
    p.drawText(label, { x, y, size, font, color: rgb(0.25, 0.27, 0.3) })
  })
  const bytes = await doc.save()
  return { bytes, pages: pages.length }
}
