export interface Vec {
  x: number
  y: number
}

export interface StrokePoint extends Vec {
  /** pression 0..1 (1 = souris / sans info de pression) */
  p: number
}

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow'

export interface BaseObject {
  id: string
  layerId: string
  name: string
  locked: boolean
  visible: boolean
  rotation: number
}

export interface StrokeObject extends BaseObject {
  kind: 'stroke'
  points: StrokePoint[]
  color: string
  width: number
  opacity: number
  /** lissage appliqué à la géométrie */
  smooth: number
}

export interface ShapeObject extends BaseObject {
  kind: 'shape'
  shape: ShapeKind
  x: number
  y: number
  w: number
  h: number
  fill: string | null
  stroke: string | null
  strokeWidth: number
}

export interface TextObject extends BaseObject {
  kind: 'text'
  x: number
  y: number
  text: string
  fontSize: number
  color: string
}

export type TresObject = StrokeObject | ShapeObject | TextObject

export interface Layer {
  id: string
  name: string
  visible: boolean
  locked: boolean
  opacity: number
}

export interface Drawing {
  id: string
  name: string
  w: number
  h: number
  bg: string
  layers: Layer[]
  objects: TresObject[]
}

export interface MediaRef {
  id: string
  name: string
  mime: string
  size: number
  blob: Blob
}

export type ProjectKind = 'sketch' | 'board'

export interface ProjectMeta {
  id: string
  kind: ProjectKind
  name: string
  /** ids des cadres (Drawing) pour une planche, ou [drawingId] pour un croquis */
  drawingIds: string[]
  createdAt: number
  updatedAt: number
  thumb?: string
}

export const DEFAULT_SHEET_W = 1200
export const DEFAULT_SHEET_H = 800

export function newLayer(id: string, name: string): Layer {
  return { id, name, visible: true, locked: false, opacity: 1 }
}

export function newDrawing(id: string, name: string, layerId: string, w = DEFAULT_SHEET_W, h = DEFAULT_SHEET_H, bg = '#ffffff'): Drawing {
  return { id, name, w, h, bg, layers: [newLayer(layerId, 'Calque 1')], objects: [] }
}

export function objectsOfLayer(d: Drawing, layerId: string): TresObject[] {
  return d.objects.filter((o) => o.layerId === layerId)
}

export function layerOf(d: Drawing, layerId: string): Layer | undefined {
  return d.layers.find((l) => l.id === layerId)
}

export function visibleObjects(d: Drawing): TresObject[] {
  const hiddenLayers = new Set(d.layers.filter((l) => !l.visible).map((l) => l.id))
  return d.objects.filter((o) => o.visible && !hiddenLayers.has(o.layerId))
}
