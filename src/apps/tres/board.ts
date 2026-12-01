import type { Board, BoardItem, Vec } from './model'

export interface ItemBounds {
  x: number
  y: number
  w: number
  h: number
}

export function itemBounds(it: BoardItem): ItemBounds {
  return { x: it.x, y: it.y, w: it.w, h: it.h }
}

export function addItem(b: Board, it: BoardItem): Board {
  return { ...b, items: [...b.items, it] }
}

export function removeItems(b: Board, ids: string[]): Board {
  const set = new Set(ids)
  return { ...b, items: b.items.filter((it) => !set.has(it.id)) }
}

export function updateItem(b: Board, id: string, patch: Partial<BoardItem>): Board {
  return { ...b, items: b.items.map((it) => (it.id === id ? ({ ...it, ...patch } as BoardItem) : it)) }
}

export function moveItems(b: Board, ids: string[], delta: Vec): Board {
  const set = new Set(ids)
  return {
    ...b,
    items: b.items.map((it) => (set.has(it.id) || (it.groupId && ids.some((i) => groupMembers(b, it.groupId!).includes(i))) ? { ...it, x: it.x + delta.x, y: it.y + delta.y } : it))
  }
}

export function resizeItem(b: Board, id: string, w: number, h: number): Board {
  return updateItem(b, id, { w: Math.max(20, w), h: Math.max(20, h) })
}

export function setItemRotation(b: Board, ids: string[], rotation: number): Board {
  const set = new Set(ids)
  return { ...b, items: b.items.map((it) => (set.has(it.id) ? { ...it, rotation } : it)) }
}

export function groupMembers(b: Board, groupId: string): string[] {
  return b.items.filter((it) => it.groupId === groupId).map((it) => it.id)
}

export function groupItems(b: Board, ids: string[], groupId: string): Board {
  const set = new Set(ids)
  return { ...b, items: b.items.map((it) => (set.has(it.id) ? { ...it, groupId } : it)) }
}

export function ungroupItems(b: Board, ids: string[]): Board {
  const set = new Set(ids)
  return { ...b, items: b.items.map((it) => (set.has(it.id) ? { ...it, groupId: null } : it)) }
}

export function moveZ(b: Board, ids: string[], dir: 1 | -1 | 'top' | 'bottom'): Board {
  const set = new Set(ids)
  const moving = b.items.filter((it) => set.has(it.id))
  const rest = b.items.filter((it) => !set.has(it.id))
  if (dir === 'top') return { ...b, items: [...rest, ...moving] }
  if (dir === 'bottom') return { ...b, items: [...moving, ...rest] }
  const items = [...b.items]
  const idx = items.map((it, i) => ({ it, i })).filter((x) => set.has(x.it.id))
  if (dir === 1) {
    for (let k = idx.length - 1; k >= 0; k--) {
      const { it, i } = idx[k]
      if (i < items.length - 1 && !set.has(items[i + 1].id)) {
        items.splice(i, 1)
        items.splice(i + 1, 0, it)
      }
    }
  } else {
    for (const { it, i } of idx) {
      if (i > 0 && !set.has(items[i - 1].id)) {
        items.splice(i, 1)
        items.splice(i - 1, 0, it)
      }
    }
  }
  return { ...b, items }
}

export type AlignKind = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

export function alignItems(b: Board, ids: string[], kind: AlignKind): Board {
  const set = new Set(ids)
  const sel = b.items.filter((it) => set.has(it.id))
  if (sel.length < 2) return b
  const all = b.items.filter((it) => set.has(it.id) || (it.groupId && sel.some((s) => s.groupId === it.groupId)))
  const boxes = all.map((it) => itemBounds(it))
  const minX = Math.min(...boxes.map((x) => x.x))
  const maxX = Math.max(...boxes.map((x) => x.x + x.w))
  const minY = Math.min(...boxes.map((x) => x.y))
  const maxY = Math.max(...boxes.map((x) => x.y + x.h))
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return {
    ...b,
    items: b.items.map((it) => {
      if (!all.includes(it)) return it
      const bb = itemBounds(it)
      switch (kind) {
        case 'left':
          return { ...it, x: minX }
        case 'right':
          return { ...it, x: maxX - bb.w }
        case 'center':
          return { ...it, x: cx - bb.w / 2 }
        case 'top':
          return { ...it, y: minY }
        case 'bottom':
          return { ...it, y: maxY - bb.h }
        case 'middle':
          return { ...it, y: cy - bb.h / 2 }
      }
    })
  }
}

export function distributeItems(b: Board, ids: string[], axis: 'h' | 'v'): Board {
  const set = new Set(ids)
  const sel = b.items.filter((it) => set.has(it.id)).sort((a, c) => (axis === 'h' ? a.x : a.y) - (axis === 'h' ? c.x : c.y))
  if (sel.length < 3) return b
  const first = itemBounds(sel[0])
  const last = itemBounds(sel[sel.length - 1])
  const total = axis === 'h' ? last.x + last.w - first.x : last.y + last.h - first.y
  const sum = sel.reduce((a, it) => a + (axis === 'h' ? it.w : it.h), 0)
  const gap = (total - sum) / (sel.length - 1)
  let pos = axis === 'h' ? first.x : first.y
  return {
    ...b,
    items: b.items.map((it) => {
      const i = sel.findIndex((s) => s.id === it.id)
      if (i < 0) return it
      const cur = { ...it }
      if (axis === 'h') {
        cur.x = pos
        pos += it.w + gap
      } else {
        cur.y = pos
        pos += it.h + gap
      }
      return cur
    })
  }
}

export function snap(v: number, grid: number): number {
  return Math.round(v / grid) * grid
}

export function hitItem(it: BoardItem, p: Vec, tolerance = 6): boolean {
  const b = itemBounds(it)
  if (!it.rotation) return p.x >= b.x - tolerance && p.x <= b.x + b.w + tolerance && p.y >= b.y - tolerance && p.y <= b.y + b.h + tolerance
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  const cos = Math.cos(-it.rotation)
  const sin = Math.sin(-it.rotation)
  const dx = p.x - c.x
  const dy = p.y - c.y
  const lx = c.x + dx * cos - dy * sin
  const ly = c.y + dx * sin + dy * cos
  return lx >= b.x - tolerance && lx <= b.x + b.w + tolerance && ly >= b.y - tolerance && ly <= b.y + b.h + tolerance
}

export function topItemAt(b: Board, p: Vec): BoardItem | null {
  for (let i = b.items.length - 1; i >= 0; i--) {
    if (hitItem(b.items[i], p)) return b.items[i]
  }
  return null
}

export function itemLabel(it: BoardItem): string {
  switch (it.kind) {
    case 'image':
      return 'Image'
    case 'note':
      return `Note « ${it.text.slice(0, 24)} »`
    case 'ref':
      return `Référence « ${it.title || 'sans titre'} »`
    case 'swatch':
      return 'Nuancier'
    case 'frame':
      return `Cadre « ${it.name} »`
  }
}
