import { columnValues, emptyView, fmtDisplay, keyOf, setColWidth, usedRange, type Sheet, type ViewState, type Workbook } from './logic'
import { uid } from './store'

export function viewOf(sh: Sheet): ViewState {
  return sh.view ?? emptyView()
}

export function cycleSort(view: ViewState, col: number): ViewState {
  const sorts = [...(view.sorts ?? [])]
  const i = sorts.findIndex((s) => s.col === col)
  if (i < 0) sorts.push({ col, dir: 1 })
  else if (sorts[i].dir === 1) sorts[i] = { col, dir: -1 }
  else sorts.splice(i, 1)
  return { ...view, sorts, sort: sorts.length ? sorts[0] : null }
}

export function setSortCriteria(view: ViewState, criteria: { col: number; dir: 1 | -1 }[]): ViewState {
  return { ...view, sorts: criteria, sort: criteria.length ? criteria[0] : null }
}

export function toggleFilterValue(view: ViewState, sh: Sheet, col: number, val: string): ViewState {
  const all = columnValues(sh, col)
  const cur = view.filters[col] ?? null
  const next: string[] = cur === null ? [...all] : [...cur]
  const i = next.indexOf(val)
  if (i >= 0) next.splice(i, 1)
  else next.push(val)
  const filters = { ...view.filters }
  filters[col] = next.length === all.length ? null : next
  return { ...view, filters }
}

export function setFilterAll(view: ViewState, col: number, on: boolean): ViewState {
  const filters = { ...view.filters }
  filters[col] = on ? null : []
  return { ...view, filters }
}

export function autoWidthPx(sh: Sheet, col: number): number {
  const used = usedRange(sh)
  let max = 2
  for (let r = 0; r <= used.maxR; r++) {
    const cell = sh.cells[keyOf(col, r)]
    if (!cell) continue
    max = Math.max(max, fmtDisplay(cell.v ?? null).length + (cell.f ? 2 : 0))
  }
  return Math.max(40, Math.min(400, max * 8 + 18))
}

export function autoWidthCol(sh: Sheet, col: number): void {
  setColWidth(sh, col, autoWidthPx(sh, col))
}

export function nextSheetName(wb: Workbook, base = 'Feuil'): string {
  const names = new Set(wb.sheets.map((s) => s.name))
  let i = wb.sheets.length + 1
  while (names.has(`${base} ${i}`)) i++
  return `${base} ${i}`
}

export function addSheet(wb: Workbook, name?: string): Sheet {
  const sh: Sheet = { id: uid(), name: name ?? nextSheetName(wb), cells: {} }
  wb.sheets.push(sh)
  return sh
}

export function duplicateSheet(wb: Workbook, id: string): Sheet | null {
  const src = wb.sheets.find((s) => s.id === id)
  if (!src) return null
  const copy: Sheet = JSON.parse(JSON.stringify(src)) as Sheet
  copy.id = uid()
  copy.name = `${src.name} — copie`
  wb.sheets.splice(wb.sheets.indexOf(src) + 1, 0, copy)
  return copy
}

export function deleteSheet(wb: Workbook, id: string): boolean {
  const i = wb.sheets.findIndex((s) => s.id === id)
  if (i < 0 || wb.sheets.length <= 1) return false
  wb.sheets.splice(i, 1)
  if (wb.activeSheetId === id) wb.activeSheetId = wb.sheets[0].id
  return true
}

export function renameSheet(wb: Workbook, id: string, name: string): boolean {
  const sh = wb.sheets.find((s) => s.id === id)
  const n = name.trim()
  if (!sh || !n) return false
  sh.name = n
  return true
}
