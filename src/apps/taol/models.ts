export type CellValue = number | string | boolean | null | { e: string }

export interface CellStyle {
  font?: string
  size?: number
  bold?: boolean
  italic?: boolean
  underline?: boolean
  color?: string
  bg?: string
  align?: 'left' | 'center' | 'right'
  fmt?: string
  borders?: Partial<Record<'t' | 'b' | 'l' | 'r', string>>
}

export interface Cell {
  v?: CellValue
  f?: string
  s?: CellStyle
  note?: string
}

export interface Box {
  c1: number
  r1: number
  c2: number
  r2: number
}

export interface CfRule {
  box: Box
  op: '>' | '<' | '=' | '<>' | 'between' | 'contains'
  val?: string
  val2?: string
  bg?: string
  bars?: boolean
}

export interface ChartObj {
  id: string
  kind: 'line' | 'bar' | 'pie'
  box: Box
  title?: string
  headerRow?: boolean
  firstColLabels?: boolean
  seriesInRows?: boolean
  x?: number
  y?: number
}

export interface Sheet {
  id: string
  name: string
  cells: Record<string, Cell>
  cf?: CfRule[]
  merged?: Record<string, Box>
  validations?: Record<number, string[]>
  widths?: Record<number, number>
  rowHeights?: Record<number, number>
  hiddenRows?: Record<number, boolean>
  hiddenCols?: Record<number, boolean>
  charts?: ChartObj[]
  view?: ViewState
}

export interface ViewState {
  sort?: { col: number; asc: boolean }[]
  filters?: Record<number, string[]>
}

export interface Workbook {
  id: string
  name: string
  sheets: Sheet[]
  activeSheetId: string
  activeCell: string
  createdAt: number
  updatedAt: number
}

export const isErr = (v: CellValue | undefined): v is { e: string } => typeof v === 'object' && v !== null && 'e' in v

export function colToIndex(col: string): number {
  let n = 0
  for (const ch of col.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

export function indexToCol(i: number): string {
  let s = ''
  let n = i + 1
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

export function keyOf(col: number, row: number): string {
  return indexToCol(col) + (row + 1)
}

export function parseKey(key: string): { col: number; row: number } | null {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(key.trim())
  if (!m) return null
  const row = parseInt(m[2], 10)
  if (!row || row < 1) return null
  return { col: colToIndex(m[1]), row: row - 1 }
}

export function cellDisplay(c: Cell | undefined): string {
  if (!c) return ''
  if (c.v !== undefined && c.v !== null && !isErr(c.v)) return String(c.v)
  if (c.v !== undefined && isErr(c.v)) return `#${c.v.e}`
  if (c.f) return `=${c.f}`
  return ''
}
