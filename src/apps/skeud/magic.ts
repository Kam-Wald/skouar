import { eraseMask } from './logic'
import { canvasToBlob, loadBitmap } from './render'

export async function eraseColor(src: Blob, x: number, y: number, tolPct: number): Promise<{ blob: Blob; erased: number; total: number }> {
  const bmp = await loadBitmap(src)
  const w = bmp.width
  const h = bmp.height
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bmp, 0, 0)
  const img = ctx.getImageData(0, 0, w, h)
  const cx = Math.max(0, Math.min(w - 1, Math.round(x)))
  const cy = Math.max(0, Math.min(h - 1, Math.round(y)))
  const o = (cy * w + cx) * 4
  const tol = (tolPct / 100) * 441.7 // distance RGB max ~441.7
  const erased = eraseMask(img.data, w, h, img.data[o], img.data[o + 1], img.data[o + 2], tol)
  ctx.putImageData(img, 0, 0)
  const blob = await canvasToBlob(canvas, 'image/png', 0.92)
  return { blob, erased, total: w * h }
}

export async function pickColor(src: Blob, x: number, y: number): Promise<string> {
  const bmp = await loadBitmap(src)
  const canvas = document.createElement('canvas')
  canvas.width = bmp.width
  canvas.height = bmp.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bmp, 0, 0)
  const img = ctx.getImageData(Math.max(0, Math.round(x)), Math.max(0, Math.round(y)), 1, 1)
  const d = img.data
  return `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
