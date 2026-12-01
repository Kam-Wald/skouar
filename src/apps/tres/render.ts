import type { Drawing, TresObject, Vec } from './model'
import { objectBounds, strokeWidthAt } from './engine'
import { visibleObjects } from './model'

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

export function drawDrawing(ctx: CanvasRenderingContext2D, d: Drawing, v: ViewTransform, opts: { selection?: Set<string>; draft?: TresObject | null; lasso?: Vec[] | null } = {}): void {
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

function drawObject(ctx: CanvasRenderingContext2D, o: TresObject, selected: boolean, isDraft = false): void {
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

export async function renderPng(d: Drawing, scale = 1, includeBg = true): Promise<Blob> {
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
    ctx.globalAlpha = layer.opacity
    for (const o of visibleObjects(d)) if (o.layerId === layer.id) drawObject(ctx, o, false)
  }
  ctx.restore()
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'))
}
