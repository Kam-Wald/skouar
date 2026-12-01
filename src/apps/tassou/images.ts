import type { Detection } from './detect'
import type { Caps, QualityLevel, TargetDef } from './matrix'
import { QUALITY_LABELS } from './matrix'
import { parseExif, type ExifInfo } from './exif'
import { searchSizeTarget } from './sizetarget'

export const MAX_PIXELS = 40_000_000

export const QUALITY_BY_LEVEL: Record<QualityLevel, number> = {
  light: 0.92,
  balanced: 0.8,
  strong: 0.62
}

export type Background = 'white' | 'black' | string

export interface ImageJobResult {
  blob: Blob
  outFormat: string
  width: number
  height: number
  targetReached: boolean
  trials: number
}

export interface DecodeResult {
  canvas: HTMLCanvasElement
  width: number
  height: number
  exif: ExifInfo
}

const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = () => rej(new Error('Image illisible'))
    img.src = url
  })

function applyOrientation(ctx: CanvasRenderingContext2D, orientation: number, w: number, h: number): void {
  switch (orientation) {
    case 2:
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
      break
    case 3:
      ctx.translate(w, h)
      ctx.rotate(Math.PI)
      break
    case 4:
      ctx.translate(0, h)
      ctx.scale(1, -1)
      break
    case 5:
      ctx.rotate(0.5 * Math.PI)
      ctx.scale(1, -1)
      break
    case 6:
      ctx.translate(h, 0)
      ctx.rotate(0.5 * Math.PI)
      break
    case 7:
      ctx.translate(h, w)
      ctx.rotate(1.5 * Math.PI)
      ctx.scale(-1, 1)
      break
    case 8:
      ctx.translate(0, w)
      ctx.rotate(-0.5 * Math.PI)
      break
    default:
      break
  }
}

export function svgOutputSize(svgText: string, preset: 'screen' | 'print150' | 'print300' | 'px640' | 'px1280' | 'px1920' | 'px2560'): { width: number; height: number } {
  const attr = (name: string): string | null => {
    const m = new RegExp(`${name}="([^"]+)"`).exec(svgText)
    return m ? m[1] : null
  }
  const vb = attr('viewBox')
  let w = parseFloat(attr('width') ?? '300')
  let h = parseFloat(attr('height') ?? '150')
  const unit = /([a-z%]+)$/i.exec(attr('width') ?? '')?.[1] ?? 'px'
  if (vb) {
    const p = vb.split(/[\s,]+/).map(Number)
    if (p.length === 4 && p[2] > 0 && p[3] > 0) {
      if (isNaN(w) || isNaN(h) || w <= 0 || h <= 0) {
        w = p[2]
        h = p[3]
      }
      const ratio = p[2] / p[3]
      if (w > 0 && (isNaN(h) || h <= 0)) h = w / ratio
    }
  }
  if (isNaN(w) || isNaN(h) || w <= 0 || h <= 0) {
    w = 300
    h = 150
  }
  const toPx = (v: number, u: string): number => {
    if (u === 'mm') return (v / 25.4) * 96
    if (u === 'cm') return (v / 2.54) * 96
    if (u === 'in') return v * 96
    if (u === 'pt') return (v / 72) * 96
    if (u === 'pc') return (v / 6) * 96
    return v
  }
  const wPx = toPx(w, unit)
  const hPx = toPx(h, /([a-z%]+)$/i.exec(attr('height') ?? '')?.[1] ?? 'px')
  let scale = 1
  if (preset === 'print150') scale = 150 / 96
  else if (preset === 'print300') scale = 300 / 96
  else if (preset === 'px640') scale = 640 / wPx
  else if (preset === 'px1280') scale = 1280 / wPx
  else if (preset === 'px1920') scale = 1920 / wPx
  else if (preset === 'px2560') scale = 2560 / wPx
  let outW = Math.max(1, Math.round(wPx * scale))
  let outH = Math.max(1, Math.round(hPx * scale))
  if (outW * outH > MAX_PIXELS) {
    const f = Math.sqrt(MAX_PIXELS / (outW * outH))
    outW = Math.max(1, Math.floor(outW * f))
    outH = Math.max(1, Math.floor(outH * f))
  }
  return { width: outW, height: outH }
}

export async function decodeImageSource(file: File, det: Detection, caps: Caps, svgPreset: Parameters<typeof svgOutputSize>[1] = 'screen'): Promise<DecodeResult> {
  let blob: Blob = file
  if (det.format === 'heic') {
    if (!caps.heicDecode) throw new Error('Décodeur HEIC indisponible sur cet appareil')
    const heic2any = (await import('heic2any')).default
    const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.95 })
    blob = Array.isArray(out) ? out[0] : out
  }
  const buf = new Uint8Array(await blob.arrayBuffer())
  const exif = det.format === 'jpeg' ? parseExif(buf) : { orientation: 1, hasGps: false, tags: [] }
  let img: HTMLImageElement
  if (det.format === 'svg') {
    const text = new TextDecoder().decode(buf)
    const svgBlob = new Blob([text], { type: 'image/svg+xml' })
    const url = URL.createObjectURL(svgBlob)
    try {
      img = await loadImage(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    const size = svgOutputSize(text, svgPreset)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.drawImage(img, 0, 0, size.width, size.height)
    return { canvas, width: size.width, height: size.height, exif }
  }
  const url = URL.createObjectURL(blob)
  try {
    img = await loadImage(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  let w = img.naturalWidth
  let h = img.naturalHeight
  if (!w || !h) throw new Error('Dimensions illisibles — fichier corrompu ?')
  if (w * h > MAX_PIXELS) throw new Error(`Image trop grande (${w}×${h} > ${MAX_PIXELS} pixels max)`)
  const swap = exif.orientation >= 5 && exif.orientation <= 8
  const canvas = document.createElement('canvas')
  canvas.width = swap ? h : w
  canvas.height = swap ? w : h
  const ctx = canvas.getContext('2d')!
  ctx.save()
  applyOrientation(ctx, exif.orientation, w, h)
  ctx.drawImage(img, 0, 0)
  ctx.restore()
  return { canvas, width: canvas.width, height: canvas.height, exif }
}

export async function encodeImage(canvas: HTMLCanvasElement, target: TargetDef, quality: number, background: Background = 'white'): Promise<Blob> {
  let src = canvas
  if (target.id === 'jpeg' && target.mime === 'image/jpeg') {
    const flat = document.createElement('canvas')
    flat.width = canvas.width
    flat.height = canvas.height
    const fctx = flat.getContext('2d')!
    fctx.fillStyle = background === 'black' ? '#000000' : background === 'white' ? '#ffffff' : background
    fctx.fillRect(0, 0, flat.width, flat.height)
    fctx.drawImage(canvas, 0, 0)
    src = flat
  }
  const blob = await new Promise<Blob | null>((res) => src.toBlob((b) => res(b), target.mime, target.id === 'png' ? undefined : quality))
  if (!blob) throw new Error('Encodage impossible')
  return blob
}

export async function convertImage(
  file: File,
  det: Detection,
  target: TargetDef,
  opts: { quality: QualityLevel; sizeTargetBytes?: number; background?: Background; svgPreset?: Parameters<typeof svgOutputSize>[1] }
): Promise<ImageJobResult> {
  const dec = await decodeImageSource(file, det, { webpEncode: true, avifDecode: true, mp3Encode: true, heicDecode: true, compressionStream: true }, opts.svgPreset)
  const levelQ = QUALITY_BY_LEVEL[opts.quality]
  if (target.sizeTarget && opts.sizeTargetBytes && opts.sizeTargetBytes > 0 && target.id !== 'png') {
    const r = await searchSizeTarget(opts.sizeTargetBytes, async (q) => encodeImage(dec.canvas, target, q, opts.background))
    const outFormat = r.blob.type === target.mime ? target.id : r.blob.type.replace('image/', '') || target.id
    return { blob: r.blob, outFormat, width: dec.width, height: dec.height, targetReached: r.reached, trials: r.trials }
  }
  const blob = await encodeImage(dec.canvas, target, levelQ, opts.background)
  const outFormat = blob.type === target.mime ? target.id : blob.type.replace('image/', '') || target.id
  return { blob, outFormat, width: dec.width, height: dec.height, targetReached: true, trials: 1 }
}

export { QUALITY_LABELS }
