import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { MargeAnnot } from './store'

export function hexRgb(hex: string): { r: number; g: number; b: number } {
  const m = hex.replace('#', '')
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m
  const n = parseInt(full, 16)
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 }
}

export function stampLabel(text: string): string {
  return text.replace(/[^\x20-\xFF]/g, '').trim()
}

export async function flattenAnnotated(srcBytes: Uint8Array, annots: MargeAnnot[], fontBytes?: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(srcBytes)
  let font
  try {
    font = fontBytes ? await doc.embedFont(fontBytes) : await doc.embedFont(StandardFonts.Helvetica)
  } catch {
    // pas de fontkit disponible pour embarquer une TTF → repli Helvetica (WinAnsi conserve les accents FR)
    font = await doc.embedFont(StandardFonts.Helvetica)
  }
  const pages = doc.getPages()
  const byPage = new Map<number, MargeAnnot[]>()
  for (const a of annots) {
    const arr = byPage.get(a.page) ?? []
    arr.push(a)
    byPage.set(a.page, arr)
  }
  for (const [p, list] of byPage) {
    const page = pages[p - 1]
    if (!page) continue
    for (const a of list) {
      const c = rgb(...Object.values(hexRgb(a.color || '#ffd54a')) as [number, number, number])
      if (a.type === 'hl') {
        const rects =
          a.rects ?? (a.x !== undefined && a.w !== undefined ? [[a.x, a.y ?? 0, a.w, a.h ?? 0] as [number, number, number, number]] : [])
        for (const [x, y, w, h] of rects) {
          page.drawRectangle({ x, y, width: w, height: h, color: c, opacity: 0.4, borderWidth: 0 })
        }
      } else if (a.type === 'ink' && a.points && a.points.length > 1) {
        for (let i = 0; i < a.points.length - 1; i++) {
          page.drawLine({ start: { x: a.points[i][0], y: a.points[i][1] }, end: { x: a.points[i + 1][0], y: a.points[i + 1][1] }, thickness: 2, color: c })
        }
      } else if (a.type === 'arrow' && a.x !== undefined && a.x2 !== undefined) {
        const x1 = a.x
        const y1 = a.y ?? 0
        const x2 = a.x2
        const y2 = a.y2 ?? 0
        page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 2.5, color: c })
        const ang = Math.atan2(y2 - y1, x2 - x1)
        for (const da of [2.6, -2.6]) {
          page.drawLine({
            start: { x: x2, y: y2 },
            end: { x: x2 - 12 * Math.cos(ang + da), y: y2 - 12 * Math.sin(ang + da) },
            thickness: 2.5,
            color: c
          })
        }
      } else if (a.type === 'circle' && a.x !== undefined && a.w !== undefined) {
        page.drawEllipse({
          x: a.x + a.w / 2,
          y: (a.y ?? 0) + (a.h ?? 0) / 2,
          xScale: a.w / 2,
          yScale: (a.h ?? 0) / 2,
          borderColor: c,
          borderWidth: 2
        })
      } else if (a.type === 'text' && a.text) {
        const size = a.size ?? 16
        a.text.split('\n').forEach((line, i) => {
          page.drawText(line, { x: a.x ?? 0, y: (a.y ?? 0) - size - i * size * 1.25, size, font, color: c })
        })
      } else if (a.type === 'note' && a.x !== undefined) {
        page.drawRectangle({ x: a.x, y: (a.y ?? 0) - 14, width: 14, height: 14, color: c, borderWidth: 0 })
        if (a.text && a.text !== '…') {
          page.drawText(a.text, { x: a.x + 18, y: (a.y ?? 0) - 11, size: 8, font, color: rgb(0.35, 0.35, 0.4) })
        }
      } else if (a.type === 'stamp' && a.text && a.x !== undefined) {
        const label = stampLabel(a.text)
        if (label) page.drawText(label, { x: a.x, y: (a.y ?? 0) - 16, size: 16, font, color: c })
      } else if (a.type === 'sign' && a.dataUrl && a.x !== undefined) {
        try {
          const b64 = a.dataUrl.split(',')[1] ?? ''
          const bin = atob(b64)
          const bytes = new Uint8Array(bin.length)
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
          const img = await doc.embedPng(bytes)
          page.drawImage(img, { x: a.x, y: (a.y ?? 0) - (a.h ?? 64), width: a.w ?? 160, height: a.h ?? 64 })
        } catch {
          // image illisible : on ignore
        }
      }
    }
  }
  return doc.save()
}
