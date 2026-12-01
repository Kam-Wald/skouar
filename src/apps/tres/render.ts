import type { Board, BoardItem, Drawing, TresObject, Vec } from './model'
import { objectBounds, strokeWidthAt } from './engine'
import { visibleObjects, type FrameItem } from './model'

export interface ViewTransform {
  zoom: number
  ox: number
  oy: number
}

export const identityView = (): ViewTransform => ({ zoom: 1, ox: 0, oy: 0 })

export function applyView(ctx: CanvasRenderingContext2D, v: ViewTransform): void {
  ctx.setTransform(v.zoom, 0, 0, v.zoom, v.ox, v.oy)
}

export function toWorld(v: ViewTransform, sx: number, sy: number): Vec {
  return { x: (sx - v.ox) / v.zoom, y: (sy - v.oy) / v.zoom }
}

export function drawDrawing(ctx: CanvasRenderingContext2D, d: Drawing, v: ViewTransform, opts: { selection?: Set<string>; draft?: TresObject | null; lasso?: Vec[] | null; excludeStudy?: boolean; images?: Map<string, HTMLImageElement> } = {}): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.fillStyle = d.bg
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  applyView(ctx, v)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, d.w, d.h)
  ctx.clip()
  const byLayer = new Map<string, TresObject[]>()
  for (const o of visibleObjects(d)) {
    const arr = byLayer.get(o.layerId) ?? []
    arr.push(o)
    byLayer.set(o.layerId, arr)
  }
  for (const layer of d.layers) {
    if (!layer.visible) continue
    if (layer.study && opts.excludeStudy) continue
    ctx.globalAlpha = layer.opacity
    if (layer.study && layer.studyMediaId) {
      const img = opts.images?.get(layer.studyMediaId)
      if (img) {
        ctx.globalAlpha = layer.studyOpacity ?? 0.5
        ctx.drawImage(img, 0, 0, d.w, d.h)
      }
    }
    ctx.globalAlpha = layer.opacity
    for (const o of byLayer.get(layer.id) ?? []) drawObject(ctx, o, opts.selection?.has(o.id) ?? false)
  }
  if (opts.draft) drawObject(ctx, opts.draft, false, true)
  if (opts.lasso && opts.lasso.length > 1) {
    ctx.globalAlpha = 1
    ctx.strokeStyle = '#db2777'
    ctx.setLineDash([5, 4])
    ctx.lineWidth = 1 / v.zoom
    ctx.beginPath()
    opts.lasso.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    ctx.closePath()
    ctx.stroke()
    ctx.setLineDash([])
  }
  ctx.restore()
}

export function drawObject(ctx: CanvasRenderingContext2D, o: TresObject, selected: boolean, isDraft = false): void {
  ctx.save()
  ctx.globalAlpha = (o.kind === 'stroke' ? o.opacity : 1) * (isDraft ? 0.85 : 1)
  if (o.kind === 'stroke') drawStroke(ctx, o)
  else if (o.kind === 'shape') drawShape(ctx, o)
  else drawText(ctx, o)
  if (selected) {
    const b = objectBounds(o)
    ctx.globalAlpha = 1
    ctx.strokeStyle = '#db2777'
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 3])
    ctx.strokeRect(b.x, b.y, b.w, b.h)
    ctx.setLineDash([])
  }
  ctx.restore()
}

function drawStroke(ctx: CanvasRenderingContext2D, o: import('./model').StrokeObject): void {
  const pts = o.points
  if (!pts.length) return
  ctx.strokeStyle = o.color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (pts.length === 1) {
    ctx.fillStyle = o.color
    ctx.beginPath()
    ctx.arc(pts[0].x, pts[0].y, strokeWidthAt(o, 0) / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    ctx.lineWidth = (strokeWidthAt(o, i - 1) + strokeWidthAt(o, i)) / 2
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
}

function drawShape(ctx: CanvasRenderingContext2D, o: import('./model').ShapeObject): void {
  ctx.save()
  const cx = o.x + o.w / 2
  const cy = o.y + o.h / 2
  ctx.translate(cx, cy)
  ctx.rotate(o.rotation)
  ctx.translate(-cx, -cy)
  ctx.beginPath()
  if (o.shape === 'rect') ctx.rect(o.x, o.y, o.w, o.h)
  else if (o.shape === 'ellipse') ctx.ellipse(cx, cy, o.w / 2, o.h / 2, 0, 0, Math.PI * 2)
  else {
    ctx.moveTo(o.x, o.y)
    ctx.lineTo(o.x + o.w, o.y + o.h)
  }
  if (o.fill && o.shape !== 'line' && o.shape !== 'arrow') {
    ctx.fillStyle = o.fill
    ctx.fill()
  }
  if (o.stroke && (o.shape === 'line' || o.shape === 'arrow' || o.fill !== null || true)) {
    ctx.strokeStyle = o.stroke
    ctx.lineWidth = o.strokeWidth
    ctx.stroke()
    if (o.shape === 'arrow') {
      const ang = Math.atan2(o.h, o.w) + o.rotation
      const ex = o.x + o.w
      const ey = o.y + o.h
      const L = 12 + o.strokeWidth * 2
      ctx.beginPath()
      ctx.moveTo(ex, ey)
      ctx.lineTo(ex - L * Math.cos(ang - 0.42), ey - L * Math.sin(ang - 0.42))
      ctx.moveTo(ex, ey)
      ctx.lineTo(ex - L * Math.cos(ang + 0.42), ey - L * Math.sin(ang + 0.42))
      ctx.stroke()
    }
  }
  ctx.restore()
}

function drawText(ctx: CanvasRenderingContext2D, o: import('./model').TextObject): void {
  ctx.save()
  ctx.translate(o.x, o.y)
  ctx.rotate(o.rotation)
  ctx.fillStyle = o.color
  ctx.font = `${o.fontSize}px sans-serif`
  ctx.textBaseline = 'alphabetic'
  const lines = o.text.split('\n')
  lines.forEach((l, i) => ctx.fillText(l, 0, i * o.fontSize * 1.25))
  ctx.restore()
}

export async function renderPng(d: Drawing, scale = 1, includeBg = true, excludeStudy = true, images?: Map<string, HTMLImageElement>): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(d.w * scale))
  canvas.height = Math.max(1, Math.round(d.h * scale))
  const ctx = canvas.getContext('2d')!
  if (!includeBg) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }
  applyView(ctx, { zoom: scale, ox: 0, oy: 0 })
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, d.w, d.h)
  ctx.clip()
  for (const layer of d.layers) {
    if (!layer.visible) continue
    if (layer.study && excludeStudy) continue
    ctx.globalAlpha = layer.opacity
    if (layer.study && layer.studyMediaId && images) {
      const img = images.get(layer.studyMediaId)
      if (img) {
        ctx.globalAlpha = layer.studyOpacity ?? 0.5
        ctx.drawImage(img, 0, 0, d.w, d.h)
      }
      ctx.globalAlpha = layer.opacity
    }
    for (const o of visibleObjects(d)) if (o.layerId === layer.id) drawObject(ctx, o, false)
  }
  ctx.restore()
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'))
}

// ---------- planche (TR2) ----------

export function drawBoard(
  ctx: CanvasRenderingContext2D,
  b: Board,
  v: ViewTransform,
  opts: {
    selection?: Set<string>
    drawings?: Map<string, Drawing>
    images?: Map<string, HTMLImageElement>
    grid?: boolean
    draftItem?: BoardItem | null
  } = {}
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.fillStyle = b.bg
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  applyView(ctx, v)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, b.w, b.h)
  ctx.clip()
  if (opts.grid) {
    ctx.strokeStyle = 'rgba(100,116,139,0.25)'
    ctx.lineWidth = 1 / v.zoom
    for (let x = 0; x <= b.w; x += 50) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, b.h)
      ctx.stroke()
    }
    for (let y = 0; y <= b.h; y += 50) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(b.w, y)
      ctx.stroke()
    }
  }
  for (const it of b.items) drawItem(ctx, it, opts)
  if (opts.draftItem) drawItem(ctx, opts.draftItem, { ...opts, selection: new Set() })
  ctx.restore()
}

function drawItem(ctx: CanvasRenderingContext2D, it: BoardItem, opts: { selection?: Set<string>; drawings?: Map<string, Drawing>; images?: Map<string, HTMLImageElement> }): void {
  ctx.save()
  const cx = it.x + it.w / 2
  const cy = it.y + it.h / 2
  ctx.translate(cx, cy)
  ctx.rotate(it.rotation)
  ctx.translate(-cx, -cy)
  const sel = opts.selection?.has(it.id)
  if (it.kind === 'image') {
    const img = opts.images?.get(it.mediaId)
    ctx.fillStyle = '#e2e8f0'
    ctx.fillRect(it.x, it.y, it.w, it.h)
    if (img) ctx.drawImage(img, it.x, it.y, it.w, it.h)
    else {
      ctx.fillStyle = '#64748b'
      ctx.font = '14px sans-serif'
      ctx.fillText('image…', it.x + 8, it.y + 20)
    }
  } else if (it.kind === 'note') {
    if (it.bg !== 'transparent') {
      ctx.fillStyle = it.bg
      ctx.fillRect(it.x, it.y, it.w, it.h)
    }
    ctx.fillStyle = it.color
    ctx.font = `${it.fontSize}px sans-serif`
    wrapText(ctx, it.text, it.x + 10, it.y + it.fontSize + 6, it.w - 20, it.fontSize * 1.3)
  } else if (it.kind === 'ref') {
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#cbd5e1'
    ctx.lineWidth = 1.5
    roundRect(ctx, it.x, it.y, it.w, it.h, 10)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 15px sans-serif'
    ctx.fillText(it.title || 'Référence', it.x + 12, it.y + 24, it.w - 24)
    if (it.url) {
      ctx.fillStyle = '#2563eb'
      ctx.font = '12px sans-serif'
      ctx.fillText(it.url, it.x + 12, it.y + 44, it.w - 24)
    }
    if (it.tags.length) {
      ctx.fillStyle = '#7c3aed'
      ctx.font = '11px sans-serif'
      ctx.fillText(it.tags.map((t) => `#${t}`).join(' '), it.x + 12, it.y + it.h - 12, it.w - 24)
    }
  } else if (it.kind === 'swatch') {
    const n = Math.max(1, it.colors.length)
    const sw = it.w / n
    it.colors.forEach((c, i) => {
      ctx.fillStyle = c
      ctx.fillRect(it.x + i * sw, it.y, sw, it.h)
    })
    ctx.strokeStyle = '#cbd5e1'
    ctx.strokeRect(it.x, it.y, it.w, it.h)
  } else if (it.kind === 'frame') {
    const fr = it as FrameItem
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(fr.x, fr.y, fr.w, fr.h)
    const d = opts.drawings?.get(fr.drawingId)
    if (d) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(fr.x, fr.y, fr.w, fr.h)
      ctx.clip()
      ctx.translate(fr.x, fr.y)
      ctx.scale(fr.w / d.w, fr.h / d.h)
      for (const layer of d.layers) {
        if (!layer.visible) continue
        ctx.globalAlpha = layer.opacity
        for (const o of visibleObjects(d)) if (o.layerId === layer.id) drawObject(ctx, o, false)
      }
      ctx.restore()
    }
    ctx.strokeStyle = sel ? '#db2777' : '#94a3b8'
    ctx.lineWidth = sel ? 2.5 : 1.5
    ctx.setLineDash([6, 4])
    ctx.strokeRect(fr.x, fr.y, fr.w, fr.h)
    ctx.setLineDash([])
    ctx.fillStyle = '#64748b'
    ctx.font = '12px sans-serif'
    ctx.fillText(fr.name, fr.x + 8, fr.y + 16)
  }
  if (sel) {
    ctx.strokeStyle = '#db2777'
    ctx.lineWidth = 1.5 / 1
    ctx.setLineDash([4, 3])
    ctx.strokeRect(it.x - 3, it.y - 3, it.w + 6, it.h + 6)
    ctx.setLineDash([])
  }
  ctx.restore()
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number): void {
  let line = ''
  let yy = y
  for (const word of text.split(/\s+/)) {
    const trial = line ? `${line} ${word}` : word
    if (ctx.measureText(trial).width > maxW && line) {
      ctx.fillText(line, x, yy)
      yy += lh
      line = word
    } else line = trial
  }
  if (line) ctx.fillText(line, x, yy)
}
