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
  /** calque d’étude : image de référence sous le dessin, exclu des exports par défaut */
  study?: boolean
  studyMediaId?: string
  studyOpacity?: number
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

// ---------- planche (TR2) ----------

export type BoardItemKind = 'image' | 'note' | 'ref' | 'swatch' | 'frame'

export interface BoardItemBase {
  id: string
  kind: BoardItemKind
  x: number
  y: number
  w: number
  h: number
  rotation: number
  locked: boolean
  groupId: string | null
}

export interface ImageItem extends BoardItemBase {
  kind: 'image'
  mediaId: string
}

export interface NoteItem extends BoardItemBase {
  kind: 'note'
  text: string
  fontSize: number
  color: string
  bg: string
}

export interface RefCardItem extends BoardItemBase {
  kind: 'ref'
  title: string
  note: string
  tags: string[]
  url: string
}

export interface ColorSource {
  mediaId: string
  /** position prélevée dans l'image, normalisée 0..1 */
  x: number
  y: number
}

export interface SwatchItem extends BoardItemBase {
  kind: 'swatch'
  colors: string[]
  /** source de chaque couleur (parallèle à colors) — la pastille reste utilisable si la source est supprimée */
  colorSources?: (ColorSource | null)[]
}

export interface FrameItem extends BoardItemBase {
  kind: 'frame'
  drawingId: string
  name: string
}

export type BoardItem = ImageItem | NoteItem | RefCardItem | SwatchItem | FrameItem

export interface Board {
  id: string
  name: string
  w: number
  h: number
  bg: string
  items: BoardItem[]
}

export interface Piste {
  id: string
  name: string
  drawingId: string
  refItemIds: string[]
  /** médias des références image — conservés tant que la piste existe */
  mediaIds: string[]
  note: string
  createdAt: number
}

export function newBoard(id: string, name: string, w = 1600, h = 1100, bg = '#f6f3ec'): Board {
  return { id, name, w, h, bg, items: [] }
}

export const BOARD_TEMPLATES: { id: string; name: string; make: (id: string) => Board }[] = [
  {
    id: 'vierge',
    name: 'Planche vierge',
    make: (id) => newBoard(id, 'Planche vierge')
  },
  {
    id: 'ambiance',
    name: 'Planche d’ambiance',
    make: (id) => {
      const b = newBoard(id, 'Planche d’ambiance')
      b.items.push(
        { id: `t-${id}`, kind: 'note', x: 60, y: 50, w: 420, h: 70, rotation: 0, locked: false, groupId: null, text: 'Ambiance', fontSize: 34, color: '#1e293b', bg: 'transparent' },
        { id: `z-${id}`, kind: 'swatch', x: 60, y: 140, w: 300, h: 60, rotation: 0, locked: false, groupId: null, colors: ['#1e293b', '#64748b', '#94a3b8', '#e2e8f0'] }
      )
      return b
    }
  },
  {
    id: 'couleurs',
    name: 'Étude de couleurs',
    make: (id) => {
      const b = newBoard(id, 'Étude de couleurs')
      b.items.push({ id: `t-${id}`, kind: 'note', x: 60, y: 50, w: 420, h: 60, rotation: 0, locked: false, groupId: null, text: 'Palette', fontSize: 30, color: '#1e293b', bg: 'transparent' })
      return b
    }
  },
  {
    id: 'composition',
    name: 'Recherche de composition',
    make: (id) => {
      const b = newBoard(id, 'Recherche de composition')
      b.items.push(
        { id: `t-${id}`, kind: 'note', x: 60, y: 50, w: 520, h: 60, rotation: 0, locked: false, groupId: null, text: 'Composition', fontSize: 30, color: '#1e293b', bg: 'transparent' },
        { id: `f-${id}`, kind: 'frame', x: 60, y: 130, w: 700, h: 460, rotation: 0, locked: false, groupId: null, drawingId: '', name: 'Cadre 1' }
      )
      return b
    }
  }
]
