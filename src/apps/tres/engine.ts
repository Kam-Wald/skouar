import type { Drawing, Layer, ShapeObject, StrokeObject, StrokePoint, TextObject, TresObject, Vec } from './model'
import { layerOf, newLayer } from './model'

export const HISTORY_LIMIT = 50

export interface Bounds {
  x: number
  y: number
  w: number
  h: number
}

export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y)

export function strokeBounds(o: StrokeObject): Bounds {
  if (!o.points.length) return { x: 0, y: 0, w: 0, h: 0 }
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const p of o.points) {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  const pad = o.width
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 }
}

export function objectBounds(o: TresObject): Bounds {
  if (o.kind === 'stroke') return strokeBounds(o)
  if (o.kind === 'shape') {
    const b = { x: o.x, y: o.y, w: o.w, h: o.h }
    return o.rotation ? rotateBounds(b, o.rotation, { x: o.x + o.w / 2, y: o.y + o.h / 2 }) : b
  }
  const w = o.text.length * o.fontSize * 0.62
  return { x: o.x, y: o.y - o.fontSize, w, h: o.fontSize * 1.3 }
}

export function rotateBounds(b: Bounds, angle: number, center: Vec): Bounds {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const corners = [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h }
  ]
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const c of corners) {
    const dx = c.x - center.x
    const dy = c.y - center.y
    const rx = center.x + dx * cos - dy * sin
    const ry = center.y + dx * sin + dy * cos
    x0 = Math.min(x0, rx)
    y0 = Math.min(y0, ry)
    x1 = Math.max(x1, rx)
    y1 = Math.max(y1, ry)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export function objectsBounds(objs: TresObject[]): Bounds | null {
  if (!objs.length) return null
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const o of objs) {
    const b = objectBounds(o)
    x0 = Math.min(x0, b.x)
    y0 = Math.min(y0, b.y)
    x1 = Math.max(x1, b.x + b.w)
    y1 = Math.max(y1, b.y + b.h)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

const pointInRotatedRect = (pt: Vec, b: Bounds, rotation: number, center: Vec): boolean => {
  if (!rotation) return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h
  const cos = Math.cos(-rotation)
  const sin = Math.sin(-rotation)
  const dx = pt.x - center.x
  const dy = pt.y - center.y
  const lx = center.x + dx * cos - dy * sin
  const ly = center.y + dx * sin + dy * cos
  return lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h
}

export function hitTest(o: TresObject, pt: Vec, tolerance = 6): boolean {
  if (o.kind === 'stroke') {
    const pts = o.points
    if (pts.length === 1) return dist(pt, pts[0]) <= o.width / 2 + tolerance
    const lim = o.width / 2 + tolerance
    for (let i = 1; i < pts.length; i++) {
      if (distToSegment(pt, pts[i - 1], pts[i]) <= lim) return true
    }
    return false
  }
  if (o.kind === 'shape') {
    const c = { x: o.x + o.w / 2, y: o.y + o.h / 2 }
    if (o.shape === 'line' || o.shape === 'arrow') {
      return distToSegment(pt, { x: o.x, y: o.y }, { x: o.x + o.w, y: o.y + o.h }) <= (o.strokeWidth || 2) / 2 + tolerance
    }
    if (o.fill) return pointInRotatedRect(pt, { x: o.x, y: o.y, w: o.w, h: o.h }, o.rotation, c)
    return pointInRotatedRect(pt, { x: o.x - tolerance, y: o.y - tolerance, w: o.w + tolerance * 2, h: o.h + tolerance * 2 }, o.rotation, c)
  }
  const b = objectBounds(o)
  return pointInRotatedRect(pt, b, o.rotation, { x: b.x + b.w / 2, y: b.y + b.h / 2 })
}

export function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const len2 = abx * abx + aby * aby
  let t = len2 ? ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2 : 0
  t = Math.max(0, Math.min(1, t))
  return dist(p, { x: a.x + abx * t, y: a.y + aby * t })
}

export function pointInPolygon(pt: Vec, poly: Vec[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export function lassoSelect(objs: TresObject[], path: Vec[]): TresObject[] {
  if (path.length < 3) return []
  return objs.filter((o) => {
    if (path.some((p) => hitTest(o, p, 2))) return true
    const b = objectBounds(o)
    const corners = [
      { x: b.x, y: b.y },
      { x: b.x + b.w, y: b.y },
      { x: b.x + b.w, y: b.y + b.h },
      { x: b.x, y: b.y + b.h },
      { x: b.x + b.w / 2, y: b.y + b.h / 2 }
    ]
    return corners.some((c) => pointInPolygon(c, path))
  })
}

/** Lissage : points de contrôle quadratiques (chaikin léger) — conservé dans le modèle */
export function smoothPoints(points: StrokePoint[], passes = 1): StrokePoint[] {
  let pts = points
  for (let k = 0; k < passes; k++) {
    if (pts.length < 3) break
    const out: StrokePoint[] = [pts[0]]
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25, p: a.p * 0.75 + b.p * 0.25 })
      out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75, p: a.p * 0.25 + b.p * 0.75 })
    }
    out.push(pts[pts.length - 1])
    pts = out
  }
  return pts
}

export function strokeWidthAt(o: StrokeObject, i: number): number {
  const p = o.points[i]?.p ?? 1
  return o.width * (0.35 + 0.65 * p)
}

// ---------- commandes (mutations pures sur Drawing) ----------

export function addObject(d: Drawing, o: TresObject): Drawing {
  return { ...d, objects: [...d.objects, o] }
}

export function removeObjects(d: Drawing, ids: string[]): Drawing {
  const set = new Set(ids)
  return { ...d, objects: d.objects.filter((o) => !set.has(o.id)) }
}

export function updateObject(d: Drawing, id: string, patch: Partial<TresObject>): Drawing {
  return { ...d, objects: d.objects.map((o) => (o.id === id ? ({ ...o, ...patch } as TresObject) : o)) }
}

export function moveObjects(d: Drawing, ids: string[], delta: Vec): Drawing {
  const set = new Set(ids)
  return {
    ...d,
    objects: d.objects.map((o) => {
      if (!set.has(o.id)) return o
      if (o.kind === 'stroke') return { ...o, points: o.points.map((p) => ({ x: p.x + delta.x, y: p.y + delta.y, p: p.p })) }
      return { ...o, x: o.x + delta.x, y: o.y + delta.y }
    })
  }
}

export function recolorObjects(d: Drawing, ids: string[], color: string): Drawing {
  const set = new Set(ids)
  return {
    ...d,
    objects: d.objects.map((o) => {
      if (!set.has(o.id)) return o
      if (o.kind === 'stroke') return { ...o, color }
      if (o.kind === 'text') return { ...o, color }
      return { ...o, stroke: o.stroke ?? null, fill: o.fill === null ? o.fill : color }
    })
  }
}

export function resizeShape(d: Drawing, id: string, w: number, h: number): Drawing {
  return updateObject(d, id, { w: Math.max(1, w), h: Math.max(1, h) } as Partial<TresObject>)
}

export function setRotation(d: Drawing, ids: string[], rotation: number): Drawing {
  const set = new Set(ids)
  return { ...d, objects: d.objects.map((o) => (set.has(o.id) ? { ...o, rotation } : o)) }
}

export function addLayer(d: Drawing, id: string, name: string): Drawing {
  return { ...d, layers: [...d.layers, newLayer(id, name)] }
}

export function renameLayer(d: Drawing, id: string, name: string): Drawing {
  return { ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, name } : l)) }
}

export function setLayerFlag(d: Drawing, id: string, patch: Partial<Pick<Layer, 'visible' | 'locked' | 'opacity'>>): Drawing {
  return { ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }
}

export function moveLayer(d: Drawing, id: string, dir: -1 | 1): Drawing {
  const i = d.layers.findIndex((l) => l.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= d.layers.length) return d
  const layers = [...d.layers]
  const [x] = layers.splice(i, 1)
  layers.splice(j, 0, x)
  return { ...d, layers }
}

export function activeLayerId(d: Drawing): string {
  return d.layers[d.layers.length - 1]?.id ?? ''
}

export function isLayerEditable(d: Drawing, layerId: string): boolean {
  const l = layerOf(d, layerId)
  return !!l && !l.locked
}

// ---------- historique (snapshots bornés) ----------

export interface History {
  past: Drawing[]
  present: Drawing
  future: Drawing[]
}

export function initHistory(d: Drawing): History {
  return { past: [], present: d, future: [] }
}

export function commit(h: History, next: Drawing): History {
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] }
}

export function undo(h: History): History {
  if (!h.past.length) return h
  const past = [...h.past]
  const prev = past.pop()!
  return { past, present: prev, future: [h.present, ...h.future].slice(0, HISTORY_LIMIT) }
}

export function redo(h: History): History {
  if (!h.future.length) return h
  const [next, ...rest] = h.future
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: rest }
}

export function canUndo(h: History): boolean {
  return h.past.length > 0
}

export function canRedo(h: History): boolean {
  return h.future.length > 0
}

export function newStroke(id: string, layerId: string, color: string, width: number, opacity: number, points: StrokePoint[], smooth = 1): StrokeObject {
  return { id, kind: 'stroke', layerId, name: 'Trait', locked: false, visible: true, rotation: 0, color, width, opacity, smooth, points: points.length > 2 ? smoothPoints(points, smooth) : points }
}

export function newShape(id: string, layerId: string, shape: ShapeObject['shape'], x: number, y: number, w: number, h: number, fill: string | null, stroke: string | null, strokeWidth: number): ShapeObject {
  return { id, kind: 'shape', layerId, name: shape, locked: false, visible: true, rotation: 0, shape, x, y, w: Math.abs(w), h: Math.abs(h), fill, stroke, strokeWidth }
}

export function newText(id: string, layerId: string, x: number, y: number, text: string, fontSize: number, color: string): TextObject {
  return { id, kind: 'text', layerId, name: 'Texte', locked: false, visible: true, rotation: 0, x, y, text, fontSize, color }
}

export function setStudyLayer(d: Drawing, layerId: string, mediaId: string | null, opacity = 0.5): Drawing {
  return {
    ...d,
    layers: d.layers.map((l) => (l.id === layerId ? { ...l, study: !!mediaId, studyMediaId: mediaId ?? undefined, studyOpacity: opacity } : { ...l, study: l.id === layerId ? !!mediaId : l.study, studyMediaId: l.id === layerId ? mediaId ?? undefined : l.studyMediaId }))
  }
}
