import { blendOp, cssFilter, extractPalette, frameGeom, layerDims, layerFont, type EditState, type GrainParams, type ImageLayer, type Layer, type MaskLayer, type Rect, type ShapeLayer, type StickerLayer, type TextLayer } from './logic'

export async function loadBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions)
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function jaggedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, amp: number, seed: number): void {
  const rnd = mulberry32(seed)
  const step = Math.max(5, Math.round(Math.min(w, h) / 36))
  ctx.beginPath()
  ctx.moveTo(x, y + rnd() * amp)
  for (let px = x + step; px < x + w - step / 2; px += step) ctx.lineTo(px, y + rnd() * amp)
  ctx.lineTo(x + w, y + rnd() * amp)
  for (let py = y + step; py < y + h - step / 2; py += step) ctx.lineTo(x + w - rnd() * amp, py)
  ctx.lineTo(x + w - rnd() * amp, y + h)
  for (let px = x + w - step; px > x + step / 2; px -= step) ctx.lineTo(px, y + h - rnd() * amp)
  ctx.lineTo(x, y + h - rnd() * amp)
  for (let py = y + h - step; py > y + step / 2; py -= step) ctx.lineTo(x + rnd() * amp, py)
  ctx.closePath()
}

export function applyGrain(ctx: CanvasRenderingContext2D, w: number, h: number, grain: GrainParams, seed: number): void {
  const rand = mulberry32(seed)
  if (grain.amount > 0) {
    const img = ctx.getImageData(0, 0, w, h)
    const d = img.data
    const amp = grain.amount * 90
    for (let i = 0; i < d.length; i += 4) {
      const n = (rand() - 0.5) * amp
      d[i] += n
      d[i + 1] += n
      d[i + 2] += n
    }
    ctx.putImageData(img, 0, 0)
  }
  if (grain.dust > 0) {
    const n = Math.round(w * h * 0.0004 * grain.dust)
    ctx.fillStyle = 'rgba(20,16,10,0.5)'
    for (let i = 0; i < n; i++) {
      ctx.beginPath()
      ctx.arc(rand() * w, rand() * h, 1 + rand() * 2.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  if (grain.scratch > 0) {
    const n = Math.round(grain.scratch * 14)
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'
    for (let i = 0; i < n; i++) {
      const x = rand() * w
      ctx.lineWidth = 0.5 + rand()
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + (rand() - 0.5) * 12, h)
      ctx.stroke()
    }
  }
  if (grain.halation > 0) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.75)
    g.addColorStop(0, 'rgba(255,240,210,0)')
    g.addColorStop(1, `rgba(255,235,200,${0.35 * grain.halation})`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }
  if (grain.vhs > 0) {
    ctx.fillStyle = `rgba(0,0,0,${0.1 * grain.vhs})`
    for (let y = rand() * 4; y < h; y += 3 + rand() * 4) ctx.fillRect(0, y, w, 1 + rand() * 2)
  }
}

function unsharp(canvas: HTMLCanvasElement, amount: number): void {
  const w = canvas.width
  const h = canvas.height
  if (w * h > 12_000_000) return
  const ctx = canvas.getContext('2d')!
  const img = ctx.getImageData(0, 0, w, h)
  const src = img.data
  const out = new Uint8ClampedArray(src)
  const a = Math.min(1, amount)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4
      for (let c = 0; c < 3; c++) {
        const center = src[i + c]
        const neighbors = src[i - 4 + c] + src[i + 4 + c] + src[i - w * 4 + c] + src[i + w * 4 + c]
        out[i + c] = center + a * (center - neighbors / 4)
      }
    }
  }
  img.data.set(out)
  ctx.putImageData(img, 0, 0)
}

const imgCache = new Map<string, ImageBitmap>()

export async function primeImage(imgId: string, blob: Blob): Promise<void> {
  if (!imgCache.has(imgId)) imgCache.set(imgId, await loadBitmap(blob))
}

export function getCachedImage(imgId: string): ImageBitmap | undefined {
  return imgCache.get(imgId)
}

export function clearImageCache(): void {
  imgCache.clear()
}

function drawTextLayer(ctx: CanvasRenderingContext2D, l: TextLayer, g: { W: number; H: number }): void {
  const px = l.size * g.W
  ctx.font = layerFont(l, px)
  const lines = l.text.split('\n')
  const lineH = px * l.lineHeight
  const blockW = Math.max(1, ...lines.map((ln) => ctx.measureText(ln).width))
  const blockH = lines.length * lineH
  const bx = l.x * g.W
  const by = l.y * g.H
  const pad = px * 0.25
  if (l.bgOpacity > 0) {
    ctx.save()
    ctx.globalAlpha = l.bgOpacity
    ctx.fillStyle = l.bg
    ctx.fillRect(bx - pad, by - pad, blockW + pad * 2, blockH + pad * 2)
    ctx.restore()
  }
  ctx.fillStyle = l.color
  ctx.textBaseline = 'top'
  ctx.textAlign = l.align === 'center' ? 'center' : l.align === 'right' ? 'right' : 'left'
  const tx = l.align === 'center' ? bx + blockW / 2 : l.align === 'right' ? bx + blockW : bx
  lines.forEach((ln, i) => ctx.fillText(ln, tx, by + i * lineH))
}

function drawStickerLayer(ctx: CanvasRenderingContext2D, l: StickerLayer, g: { W: number; H: number }): void {
  const px = l.size * g.W
  ctx.font = `${Math.round(px)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.fillText(l.emoji, l.x * g.W, l.y * g.H)
}

function drawImageLayer(ctx: CanvasRenderingContext2D, l: ImageLayer, g: { W: number; H: number }): void {
  const bmp = getCachedImage(l.imgId)
  if (!bmp) return
  ctx.drawImage(bmp, l.x * g.W, l.y * g.H, l.w * g.W, l.h * g.H)
}

function drawShapeLayer(ctx: CanvasRenderingContext2D, l: ShapeLayer, g: { W: number; H: number }): void {
  const x = l.x * g.W
  const y = l.y * g.H
  const w = l.w * g.W
  const h = l.h * g.H
  ctx.strokeStyle = l.color
  ctx.fillStyle = l.color
  ctx.lineWidth = Math.max(1, l.width * (g.W / 800))
  if (l.shape === 'arrow') {
    const yc = y + h / 2
    ctx.beginPath()
    ctx.moveTo(x, yc)
    ctx.lineTo(x + w, yc)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x + w, yc)
    ctx.lineTo(x + w - h * 0.9, yc - h * 0.45)
    ctx.lineTo(x + w - h * 0.9, yc + h * 0.45)
    ctx.closePath()
    ctx.fill()
  } else if (l.shape === 'circle') {
    ctx.beginPath()
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
    ctx.stroke()
  } else if (l.shape === 'highlight') {
    ctx.save()
    ctx.globalAlpha = (ctx.globalAlpha || 1) * 0.4
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, h / 3)
    ctx.fill()
    ctx.restore()
  } else {
    const r = Math.min(w, h) / 2
    ctx.beginPath()
    ctx.arc(x + r, y + r, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = `700 ${Math.round(r * 1.1)}px Inter, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(l.num), x + r, y + r + 1)
  }
}

function drawMaskLayer(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, l: MaskLayer, g: { W: number; H: number }): void {
  const x = Math.round(l.x * g.W)
  const y = Math.round(l.y * g.H)
  const w = Math.max(2, Math.round(l.w * g.W))
  const h = Math.max(2, Math.round(l.h * g.H))
  const tmp = document.createElement('canvas')
  tmp.width = w
  tmp.height = h
  const tctx = tmp.getContext('2d')!
  tctx.drawImage(canvas, x, y, w, h, 0, 0, w, h)
  if (l.mode === 'pixel') {
    const s = Math.max(2, Math.round(Math.min(w, h) / 10))
    const tiny = document.createElement('canvas')
    tiny.width = s
    tiny.height = Math.max(2, Math.round((s * h) / w))
    const tinyCtx = tiny.getContext('2d')!
    tinyCtx.imageSmoothingEnabled = false
    tinyCtx.drawImage(tmp, 0, 0, tiny.width, tiny.height)
    tctx.imageSmoothingEnabled = false
    tctx.clearRect(0, 0, w, h)
    tctx.drawImage(tiny, 0, 0, w, h)
  } else {
    ctx.save()
    ctx.filter = `blur(${Math.max(4, Math.round(Math.min(w, h) * 0.08))}px)`
    ctx.drawImage(tmp, x, y, w, h)
    ctx.restore()
    return
  }
  ctx.drawImage(tmp, x, y, w, h)
}

export function renderEdit(bmp: ImageBitmap, st: EditState, maxW = 0): HTMLCanvasElement {
  const imgW = bmp.width
  const imgH = bmp.height
  const crop: Rect = st.crop ?? { x: 0, y: 0, w: imgW, h: imgH }
  const swapped = st.rot === 90 || st.rot === 270
  let w = swapped ? crop.h : crop.w
  let h = swapped ? crop.w : crop.h
  if (st.size) {
    const s = st.size.w / w
    w = Math.max(1, st.size.w)
    h = Math.max(1, Math.round(h * s))
  }
  if (maxW > 0 && w > maxW) {
    const s = maxW / w
    w = maxW
    h = Math.round(h * s)
  }
  const fr = ((st.fineRot ?? 0) * Math.PI) / 180
  const iw0 = w
  const ih0 = h
  let bw = w
  let bh = h
  if (fr) {
    bw = Math.round(Math.abs(w * Math.cos(fr)) + Math.abs(h * Math.sin(fr)))
    bh = Math.round(Math.abs(w * Math.sin(fr)) + Math.abs(h * Math.cos(fr)))
  }
  const g = frameGeom(bw, bh, st.frame)

  const off = document.createElement('canvas')
  off.width = iw0
  off.height = ih0
  const octx = off.getContext('2d')!
  octx.filter = cssFilter(st.filter)
  octx.drawImage(bmp, crop.x, crop.y, crop.w, crop.h, 0, 0, g.iw, g.ih)
  if (st.filter.sharpen > 0) unsharp(off, st.filter.sharpen)
  if (st.frame.scan) {
    octx.filter = 'none'
    octx.fillStyle = 'rgba(0,0,0,0.16)'
    for (let y = 0; y < g.ih; y += 3) octx.fillRect(0, y, g.iw, 1)
  }
  if (st.grain) {
    octx.filter = 'none'
    applyGrain(octx, g.iw, g.ih, st.grain, (w * 733 + h * 131 + 77) >>> 0)
  }

  const canvas = document.createElement('canvas')
  canvas.width = g.W
  canvas.height = g.H
  const ctx = canvas.getContext('2d')!
  const tornEdge = st.frame.torn || st.frame.burnt
  const seed = (w * 733 + h * 131) >>> 0
  if (st.frame.burnt) {
    const bg = ctx.createLinearGradient(0, 0, g.W, g.H)
    bg.addColorStop(0, '#241609')
    bg.addColorStop(0.5, '#120b06')
    bg.addColorStop(1, '#2b1a0c')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, g.W, g.H)
  } else if (st.frame.torn) {
    const bg = ctx.createLinearGradient(0, 0, 0, g.H)
    bg.addColorStop(0, '#faf7f0')
    bg.addColorStop(1, '#efe9dc')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, g.W, g.H)
  } else if (st.frame.film) {
    ctx.fillStyle = '#141414'
    ctx.fillRect(0, 0, g.W, g.H)
  } else if (st.frame.stamp) {
    ctx.fillStyle = st.frame.stampColor
    ctx.fillRect(0, 0, g.W, g.H)
  } else if (st.frame.lace) {
    ctx.fillStyle = '#fdfbf7'
    ctx.fillRect(0, 0, g.W, g.H)
  } else if (st.frame.neon) {
    ctx.fillStyle = '#0b0b14'
    ctx.fillRect(0, 0, g.W, g.H)
  } else if (st.frame.mat) {
    ctx.fillStyle = st.frame.matColor
    ctx.fillRect(0, 0, g.W, g.H)
  } else if (st.frame.letterbox) {
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, g.W, g.H)
  }
  ctx.save()
  if (tornEdge) {
    jaggedRect(ctx, g.ix, g.iy, g.iw, g.ih, g.edge, seed)
    ctx.clip()
  } else if (g.circle) {
    ctx.beginPath()
    ctx.arc(g.ix + g.iw / 2, g.iy + g.ih / 2, Math.min(g.iw, g.ih) / 2, 0, Math.PI * 2)
    ctx.clip()
  } else if (g.radius > 0 && !st.frame.shadow) {
    ctx.beginPath()
    ctx.roundRect(g.ix, g.iy, g.iw, g.ih, g.radius * (g.iw / w))
    ctx.clip()
  }
  if (st.frame.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 24
    ctx.shadowOffsetY = 12
    ctx.fillStyle = '#000000'
    ctx.fillRect(g.ix, g.iy, g.iw, g.ih)
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
  }
  ctx.translate(g.ix + g.iw / 2, g.iy + g.ih / 2)
  ctx.rotate((st.rot * Math.PI) / 180 + fr)
  ctx.scale(st.flipH ? -1 : 1, st.flipV ? -1 : 1)
  ctx.drawImage(off, -iw0 / 2, -ih0 / 2, iw0, ih0)
  ctx.restore()
  if (tornEdge) {
    jaggedRect(ctx, g.ix, g.iy, g.iw, g.ih, g.edge, seed)
    if (st.frame.burnt) {
      ctx.save()
      ctx.shadowColor = 'rgba(255,122,26,0.85)'
      ctx.shadowBlur = g.edge * 1.6
      ctx.strokeStyle = 'rgba(255,140,40,0.9)'
      ctx.lineWidth = Math.max(2, g.edge * 0.22)
      ctx.stroke()
      ctx.restore()
      jaggedRect(ctx, g.ix, g.iy, g.iw, g.ih, g.edge, seed)
      ctx.strokeStyle = 'rgba(20,10,4,0.85)'
      ctx.lineWidth = Math.max(3, g.edge * 0.4)
      ctx.stroke()
    } else {
      ctx.save()
      ctx.shadowColor = 'rgba(60,45,20,0.4)'
      ctx.shadowBlur = g.edge * 0.7
      ctx.shadowOffsetY = g.edge * 0.18
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.restore()
    }
  }
  if (st.frame.border || st.frame.double) {
    const bw = st.frame.borderWidth * (g.W / w)
    ctx.strokeStyle = st.frame.borderColor
    ctx.lineWidth = bw
    ctx.strokeRect(g.ix + bw / 2, g.iy + bw / 2, g.iw - bw, g.ih - bw)
    if (st.frame.double) {
      const gap = Math.max(6, Math.round(g.iw * 0.03))
      const lw = Math.max(2, bw / 2)
      ctx.lineWidth = lw
      ctx.strokeRect(g.ix + gap + lw / 2, g.iy + gap + lw / 2, g.iw - 2 * gap - lw, g.ih - 2 * gap - lw)
    }
  }
  if (st.frame.stamp || st.frame.lace || st.frame.film) {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    ctx.beginPath()
    if (st.frame.stamp) {
      for (let x = g.ix - 4; x <= g.ix + g.iw + 4; x += 10) {
        ctx.moveTo(x + 4.5, g.iy - 2)
        ctx.arc(x, g.iy - 2, 4.5, 0, Math.PI * 2)
        ctx.moveTo(x + 4.5, g.iy + g.ih + 2)
        ctx.arc(x, g.iy + g.ih + 2, 4.5, 0, Math.PI * 2)
      }
      for (let y = g.iy - 4; y <= g.iy + g.ih + 4; y += 10) {
        ctx.moveTo(g.ix - 2, y + 4.5)
        ctx.arc(g.ix - 2, y, 4.5, 0, Math.PI * 2)
        ctx.moveTo(g.ix + g.iw + 2, y + 4.5)
        ctx.arc(g.ix + g.iw + 2, y, 4.5, 0, Math.PI * 2)
      }
    }
    if (st.frame.lace) {
      const r = 6.5
      for (let x = 2; x <= g.W - 2; x += 14) {
        ctx.moveTo(x + r, 1)
        ctx.arc(x, 1, r, 0, Math.PI * 2)
        ctx.moveTo(x + r, g.H - 1)
        ctx.arc(x, g.H - 1, r, 0, Math.PI * 2)
      }
      for (let y = 2; y <= g.H - 2; y += 14) {
        ctx.moveTo(1, y + r)
        ctx.arc(1, y, r, 0, Math.PI * 2)
        ctx.moveTo(g.W - 1, y + r)
        ctx.arc(g.W - 1, y, r, 0, Math.PI * 2)
      }
    }
    if (st.frame.film) {
      const fm = Math.max(22, Math.round(h * 0.09))
      for (let y = g.iy + 6; y < g.iy + g.ih - 10; y += 18) {
        ctx.rect(g.ix - fm + 5, y, fm - 10, 10)
        ctx.rect(g.ix + g.iw + 5, y, fm - 10, 10)
      }
    }
    ctx.fill()
    ctx.restore()
  }
  if (st.frame.wood) {
    const bw = st.frame.borderWidth * (g.W / w)
    const grad = ctx.createLinearGradient(0, 0, g.W, g.H)
    grad.addColorStop(0, '#9c6b35')
    grad.addColorStop(0.35, '#6e4525')
    grad.addColorStop(0.65, '#b07a42')
    grad.addColorStop(1, '#5a3a1f')
    ctx.strokeStyle = grad
    ctx.lineWidth = bw
    ctx.strokeRect(g.ix + bw / 2, g.iy + bw / 2, g.iw - bw, g.ih - bw)
    if (g.iw > bw * 2 + 8 && g.ih > bw * 2 + 8) {
      ctx.strokeStyle = 'rgba(40,20,5,0.6)'
      ctx.lineWidth = 2
      ctx.strokeRect(g.ix + bw + 2, g.iy + bw + 2, g.iw - 2 * bw - 4, g.ih - 2 * bw - 4)
    }
  }
  if (st.frame.gold) {
    const bw = st.frame.borderWidth * (g.W / w)
    const grad = ctx.createLinearGradient(0, 0, g.W, g.H)
    grad.addColorStop(0, '#f6d878')
    grad.addColorStop(0.4, '#caa22f')
    grad.addColorStop(0.7, '#8a6a14')
    grad.addColorStop(1, '#e9c766')
    ctx.strokeStyle = grad
    ctx.lineWidth = bw
    ctx.strokeRect(g.ix + bw / 2, g.iy + bw / 2, g.iw - bw, g.ih - bw)
    if (st.frame.double) {
      const gap = Math.max(6, Math.round(g.iw * 0.03))
      ctx.strokeStyle = '#7a5c10'
      ctx.lineWidth = Math.max(2, bw / 3)
      ctx.strokeRect(g.ix + gap + bw / 4, g.iy + gap + bw / 4, g.iw - 2 * gap - bw / 2, g.ih - 2 * gap - bw / 2)
    }
  }
  if (st.frame.neon) {
    ctx.save()
    ctx.shadowColor = st.frame.neonColor
    ctx.shadowBlur = 18
    ctx.strokeStyle = st.frame.neonColor
    ctx.lineWidth = 3
    ctx.strokeRect(g.ix + 1.5, g.iy + 1.5, g.iw - 3, g.ih - 3)
    ctx.globalAlpha = 0.5
    ctx.lineWidth = 7
    ctx.strokeRect(g.ix + 3.5, g.iy + 3.5, g.iw - 7, g.ih - 7)
    ctx.restore()
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = 1
    ctx.strokeRect(g.ix + 1.5, g.iy + 1.5, g.iw - 3, g.ih - 3)
  }
  if (st.frame.sketch) {
    const amp = Math.max(4, Math.round(Math.min(w, h) * 0.012))
    ctx.strokeStyle = st.frame.borderColor
    ctx.lineWidth = 3
    jaggedRect(ctx, g.ix, g.iy, g.iw, g.ih, amp, seed)
    ctx.stroke()
    ctx.globalAlpha = 0.75
    ctx.lineWidth = 1.6
    jaggedRect(ctx, g.ix + 1.5, g.iy + 1.5, g.iw - 3, g.ih - 3, amp, seed + 7)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (st.frame.corners) {
    const cs = Math.max(26, Math.round(Math.min(g.iw, g.ih) * 0.09))
    ctx.fillStyle = st.frame.cornerColor
    ctx.beginPath()
    ctx.moveTo(g.ix, g.iy)
    ctx.lineTo(g.ix + cs, g.iy)
    ctx.lineTo(g.ix, g.iy + cs)
    ctx.moveTo(g.ix + g.iw, g.iy)
    ctx.lineTo(g.ix + g.iw - cs, g.iy)
    ctx.lineTo(g.ix + g.iw, g.iy + cs)
    ctx.moveTo(g.ix, g.iy + g.ih)
    ctx.lineTo(g.ix + cs, g.iy + g.ih)
    ctx.lineTo(g.ix, g.iy + g.ih - cs)
    ctx.moveTo(g.ix + g.iw, g.iy + g.ih)
    ctx.lineTo(g.ix + g.iw - cs, g.iy + g.ih)
    ctx.lineTo(g.ix + g.iw, g.iy + g.ih - cs)
    ctx.fill()
  }
  if (st.frame.tape) {
    ctx.save()
    ctx.fillStyle = 'rgba(250,240,190,0.72)'
    ctx.shadowColor = 'rgba(0,0,0,0.15)'
    ctx.shadowBlur = 4
    ctx.shadowOffsetY = 2
    const pts: [number, number, number][] = [
      [g.ix, g.iy, -0.6],
      [g.ix + g.iw, g.iy, 0.6],
      [g.ix, g.iy + g.ih, 0.6],
      [g.ix + g.iw, g.iy + g.ih, -0.6]
    ]
    for (const [cx, cy, rot] of pts) {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(rot)
      ctx.fillRect(-32, -11, 64, 22)
      ctx.restore()
    }
    ctx.restore()
  }
  if (st.frame.splatter) {
    const rnd = mulberry32((seed ^ 0x9e3779b9) >>> 0)
    ctx.fillStyle = st.frame.splatColor
    for (let i = 0; i < 18; i++) {
      const c = Math.floor(rnd() * 4)
      const cx = c % 2 === 0 ? g.ix : g.ix + g.iw
      const cy = c < 2 ? g.iy : g.iy + g.ih
      const px = cx + (rnd() * 64 - 32)
      const py = cy + (rnd() * 64 - 32)
      ctx.globalAlpha = 0.55 + rnd() * 0.4
      ctx.beginPath()
      ctx.arc(px, py, 1.5 + rnd() * 5.5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
  for (const l of st.layers) {
    if (l.visible === false) continue
    ctx.save()
    ctx.globalAlpha = l.opacity ?? 1
    if (l.kind === 'image') ctx.globalCompositeOperation = blendOp(l.blend) as GlobalCompositeOperation
    const bw = l.kind === 'text' || l.kind === 'sticker' ? layerDims(l, g.W, (t) => t.length * (l.kind === 'text' ? l.size * g.W : l.size * g.W) * 0.5).w : l.w * g.W
    const bh = l.kind === 'text' || l.kind === 'sticker' ? layerDims(l, g.W, (t) => t.length * l.size * g.W * 0.5).h : l.h * g.H
    const cx = l.x * g.W + bw / 2
    const cy = l.y * g.H + bh / 2
    if (l.rot) {
      ctx.translate(cx, cy)
      ctx.rotate((l.rot * Math.PI) / 180)
      ctx.translate(-cx, -cy)
    }
    if (l.kind === 'text') drawTextLayer(ctx, l, g)
    else if (l.kind === 'sticker') drawStickerLayer(ctx, l, g)
    else if (l.kind === 'image') drawImageLayer(ctx, l, g)
    else if (l.kind === 'shape') drawShapeLayer(ctx, l, g)
    else drawMaskLayer(ctx, canvas, l, g)
    ctx.restore()
  }
  if (g.vig > 0) {
    const grad = ctx.createRadialGradient(g.W / 2, g.H / 2, Math.min(g.W, g.H) * 0.35, g.W / 2, g.H / 2, Math.max(g.W, g.H) * 0.75)
    grad.addColorStop(0, 'rgba(0,0,0,0)')
    grad.addColorStop(1, `rgba(0,0,0,${g.vig})`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, g.W, g.H)
  }
  return canvas
}

export function measureLayer(l: Layer, iw: number): { w: number; h: number } {
  const c = document.createElement('canvas').getContext('2d')!
  return layerDims(l, iw, (text, px, font) => {
    c.font = font
    return c.measureText(text).width
  })
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob null'))), type, quality))
}

export async function downloadBlob(blob: Blob, name: string): Promise<void> {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

export function fitScale(imgW: number, imgH: number, maxW: number, maxH: number): number {
  return Math.min(1, maxW / imgW, maxH / imgH)
}

export function renderMontage(bmps: ImageBitmap[], cols: number, rows: number, gap: number, bg: string, cellW = 640): HTMLCanvasElement {
  const cellH = Math.round(cellW * 0.75)
  const W = cols * cellW + (cols + 1) * gap
  const H = rows * cellH + (rows + 1) * gap
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  bmps.slice(0, cols * rows).forEach((bmp, i) => {
    const cx = gap + (i % cols) * (cellW + gap)
    const cy = gap + Math.floor(i / cols) * (cellH + gap)
    const sc = Math.max(cellW / bmp.width, cellH / bmp.height)
    const dw = bmp.width * sc
    const dh = bmp.height * sc
    ctx.save()
    ctx.beginPath()
    ctx.rect(cx, cy, cellW, cellH)
    ctx.clip()
    ctx.drawImage(bmp, cx + (cellW - dw) / 2, cy + (cellH - dh) / 2, dw, dh)
    ctx.restore()
  })
  return canvas
}

export function paletteOf(bmp: ImageBitmap, n = 5): string[] {
  const target = 96
  const sc = Math.min(1, target / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * sc))
  c.height = Math.max(1, Math.round(bmp.height * sc))
  const ctx = c.getContext('2d')!
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  const d = ctx.getImageData(0, 0, c.width, c.height)
  return extractPalette(d.data, c.width, c.height, n)
}

export async function exportAnimated(bmp: ImageBitmap, st: EditState, seconds: number, onFrame?: (t: number) => void): Promise<Blob> {
  const base = renderEdit(bmp, st)
  const canvas = document.createElement('canvas')
  canvas.width = base.width
  canvas.height = base.height
  const ctx = canvas.getContext('2d')!
  const fps = 30
  const frames = Math.max(8, Math.round(seconds * fps))
  let mime = 'video/webm;codecs=vp9'
  if (typeof MediaRecorder !== 'undefined' && !MediaRecorder.isTypeSupported(mime)) mime = 'video/webm'
  const rec = new MediaRecorder(canvas.captureStream(fps), { mimeType: mime })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
  }
  rec.start()
  for (let f = 0; f <= frames; f++) {
    const t = f / frames
    const w = Math.sin(t * Math.PI * 2)
    const anim: EditState = {
      ...st,
      filter: { ...st.filter, brightness: st.filter.brightness * (1 + 0.22 * w), hue: st.filter.hue + 45 * w, contrast: st.filter.contrast * (1 + 0.12 * w) }
    }
    const fr = renderEdit(bmp, anim)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(fr, 0, 0)
    onFrame?.(t)
    await new Promise((r) => setTimeout(r, 1000 / fps))
  }
  await new Promise<void>((res) => {
    rec.onstop = () => res()
    rec.stop()
  })
  return new Blob(chunks, { type: 'video/webm' })
}
