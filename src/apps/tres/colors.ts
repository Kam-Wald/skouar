import { clampChroma, converter, formatHex, oklch, parse } from 'culori'

const toRgb = converter('rgb')

/** Composite un pixel (avec alpha) sur du blanc — couleur réellement retenue. */
export function compositeOverWhite(r: number, g: number, b: number, a: number): { r: number; g: number; b: number; a: number } {
  const t = a / 255
  return {
    r: Math.round(r * t + 255 * (1 - t)),
    g: Math.round(g * t + 255 * (1 - t)),
    b: Math.round(b * t + 255 * (1 - t)),
    a
  }
}

export function rgbaToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`
}

/** Prélève la couleur d'un pixel d'une image (compositée sur blanc si alpha < 255). */
export function sampleImageColor(img: HTMLImageElement, nx: number, ny: number): { hex: string; alpha: number } {
  const w = Math.max(1, img.naturalWidth || img.width)
  const h = Math.max(1, img.naturalHeight || img.height)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return { hex: '#000000', alpha: 255 }
  ctx.drawImage(img, 0, 0, w, h)
  const px = Math.max(0, Math.min(w - 1, Math.floor(nx * w)))
  const py = Math.max(0, Math.min(h - 1, Math.floor(ny * h)))
  const d = ctx.getImageData(px, py, 1, 1).data
  const c = compositeOverWhite(d[0], d[1], d[2], d[3])
  return { hex: rgbaToHex(c.r, c.g, c.b), alpha: d[3] }
}

/** Variante plus claire / plus sombre calculée en OKLCH, ramenée en sRGB exportable. */
export function shadeVariant(hex: string, dir: 'lighter' | 'darker'): string {
  const parsed = parse(hex)
  if (!parsed) return hex
  const lab = oklch(parsed)
  const l = Math.max(0, Math.min(1, (lab.l ?? 0.5) + (dir === 'lighter' ? 0.09 : -0.09)))
  const clamped = clampChroma({ ...lab, l }, 'rgb')
  const rgb = toRgb(clamped)
  if (!rgb) return hex
  return formatHex(rgb)
}
