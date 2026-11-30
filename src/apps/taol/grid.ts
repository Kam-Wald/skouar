import {
  fmtDisplay,
  keyOf,
  parseFormula,
  parseInput,
  parseKey,
  serializeFormula,
  shiftRefs,
  statusOf,
  tsvParse,
  usedRange,
  type Box,
  type Cell,
  type CellValue,
  type Sheet,
  type Workbook
} from './logic'

export interface Sel {
  c1: number
  r1: number
  c2: number
  r2: number
}

export const normBox = (c1: number, r1: number, c2: number, r2: number): Sel => ({
  c1: Math.min(c1, c2),
  r1: Math.min(r1, r2),
  c2: Math.max(c1, c2),
  r2: Math.max(r1, r2)
})

export const boxOfKey = (key: string): Sel | null => {
  const p = parseKey(key)
  return p ? normBox(p.col, p.row, p.col, p.row) : null
}

export const boxContains = (b: Sel, c: number, r: number): boolean => c >= b.c1 && c <= b.c2 && r >= b.r1 && r <= b.r2

export const selContains = (boxes: Sel[], c: number, r: number): boolean => boxes.some((b) => boxContains(b, c, r))

export function boxCells(sh: Sheet, b: Sel): { key: string; col: number; row: number; cell: Cell | undefined }[] {
  const out: { key: string; col: number; row: number; cell: Cell | undefined }[] = []
  for (let r = b.r1; r <= b.r2; r++) {
    for (let c = b.c1; c <= b.c2; c++) {
      const key = keyOf(c, r)
      out.push({ key, col: c, row: r, cell: sh.cells[key] })
    }
  }
  return out
}

export function moveBox(b: Sel, dc: number, dr: number, maxC: number, maxR: number): Sel {
  const w = b.c2 - b.c1
  const h = b.r2 - b.r1
  const c1 = Math.max(0, Math.min(b.c1 + dc, maxC - w))
  const r1 = Math.max(0, Math.min(b.r1 + dr, maxR - h))
  return { c1, r1, c2: c1 + w, r2: r1 + h }
}

export interface Clip {
  box: Sel
  cells: Record<string, Cell>
}

export function copyClip(sh: Sheet, b: Sel): Clip {
  const cells: Record<string, Cell> = {}
  for (const { key, col, row, cell } of boxCells(sh, b)) {
    if (cell) cells[keyOf(col - b.c1, row - b.r1)] = { ...cell, s: cell.s ? { ...cell.s } : undefined }
  }
  return { box: { ...b }, cells }
}

export type PasteMode = 'all' | 'values' | 'formulas' | 'styles'

export function pasteClip(sh: Sheet, at: Sel, clip: Clip, mode: PasteMode): void {
  for (const [rk, cell] of Object.entries(clip.cells)) {
    const p = parseKey(rk)
    if (!p) continue
    const key = keyOf(at.c1 + p.col, at.r1 + p.row)
    const dc = at.c1 + p.col - (clip.box.c1 + p.col)
    const dr = at.r1 + p.row - (clip.box.r1 + p.row)
    const cur = sh.cells[key] ?? {}
    if (mode === 'values') {
      sh.cells[key] = { v: cell.v, s: cell.s ? { ...cell.s } : undefined }
    } else if (mode === 'formulas') {
      const f = cell.f ? serializeFormula(shiftRefs(parseFormula(cell.f), dc, dr)) : undefined
      sh.cells[key] = { f, v: cell.f ? undefined : cell.v, s: cell.s ? { ...cell.s } : undefined }
    } else if (mode === 'styles') {
      sh.cells[key] = { ...cur, s: cell.s ? { ...cell.s } : undefined }
    } else {
      const nc: Cell = { v: cell.v, s: cell.s ? { ...cell.s } : undefined }
      if (cell.f) nc.f = serializeFormula(shiftRefs(parseFormula(cell.f), dc, dr))
      sh.cells[key] = nc
    }
  }
}

export function pasteTsv(sh: Sheet, at: Sel, text: string): number {
  const grid = tsvParse(text)
  let n = 0
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const v = grid[r][c]
      if (v === '') continue
      const key = keyOf(at.c1 + c, at.r1 + r)
      sh.cells[key] = parseInput(v)
      n++
    }
  }
  return n
}

export function fillDown(sh: Sheet, b: Sel): void {
  for (let r = b.r1 + 1; r <= b.r2; r++) {
    for (let c = b.c1; c <= b.c2; c++) {
      const src = sh.cells[keyOf(c, b.r1)]
      const key = keyOf(c, r)
      if (!src) {
        delete sh.cells[key]
        continue
      }
      const dr = r - b.r1
      const nc: Cell = { v: src.v, s: src.s ? { ...src.s } : undefined }
      if (src.f) nc.f = serializeFormula(shiftRefs(parseFormula(src.f), 0, dr))
      sh.cells[key] = nc
    }
  }
}

export function fillRight(sh: Sheet, b: Sel): void {
  for (let c = b.c1 + 1; c <= b.c2; c++) {
    for (let r = b.r1; r <= b.r2; r++) {
      const src = sh.cells[keyOf(b.c1, r)]
      const key = keyOf(c, r)
      if (!src) {
        delete sh.cells[key]
        continue
      }
      const dc = c - b.c1
      const nc: Cell = { v: src.v, s: src.s ? { ...src.s } : undefined }
      if (src.f) nc.f = serializeFormula(shiftRefs(parseFormula(src.f), dc, 0))
      sh.cells[key] = nc
    }
  }
}

export const SNAP_CAP = 100

export function pushSnap(past: Workbook[], future: Workbook[], wb: Workbook): { past: Workbook[]; future: Workbook[] } {
  return { past: [...past, JSON.parse(JSON.stringify(wb)) as Workbook].slice(-SNAP_CAP), future: [] }
}

export function undoSnap(past: Workbook[], future: Workbook[], cur: Workbook): { wb: Workbook; past: Workbook[]; future: Workbook[] } | null {
  if (!past.length) return null
  return { wb: past[past.length - 1], past: past.slice(0, -1), future: [...future, cur] }
}

export function redoSnap(past: Workbook[], future: Workbook[], cur: Workbook): { wb: Workbook; past: Workbook[]; future: Workbook[] } | null {
  if (!future.length) return null
  return { wb: future[future.length - 1], past: [...past, cur], future: future.slice(0, -1) }
}

export function statusSel(sh: Sheet, boxes: Sel[]): { nb: number; somme: number; moyenne: number | null } {
  const seen = new Set<string>()
  const vals: CellValue[] = []
  for (const b of boxes) {
    for (const { key, cell } of boxCells(sh, b)) {
      if (seen.has(key)) continue
      seen.add(key)
      if (cell?.v !== undefined) vals.push(cell.v)
    }
  }
  return statusOf(vals)
}

export function gotoKey(q: string): string | null {
  const p = parseKey(q.trim().toUpperCase())
  return p ? keyOf(p.col, p.row) : null
}

export function gridDims(sh: Sheet, minC = 7, minR = 9): { maxC: number; maxR: number } {
  const u = usedRange(sh)
  return { maxC: Math.max(minC, u.maxC), maxR: Math.max(minR, u.maxR) }
}

export function displayOf(cell: Cell | undefined): string {
  if (!cell) return ''
  if (cell.v !== undefined && cell.v !== null) return typeof cell.v === 'object' ? `#${cell.v.e}` : fmtDisplay(cell.v)
  if (cell.f) return `=${cell.f}`
  return ''
}

export function formulaText(cell: Cell | undefined): string {
  if (!cell) return ''
  return cell.f ? `=${cell.f}` : displayOf(cell)
}

export type { Box }
