import { autoWidthPx } from './views'
import { fmtDisplay, keyOf, parseInput, parseKey, usedRange, type Cell, type Sheet, type Workbook } from './logic'
import { uid } from './store'

export const WB_FORMAT = 'skouar-taol-classeur'
export const WB_VERSION = 1

export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'classeur'
}

export function serializeWorkbook(wb: Workbook): string {
  return JSON.stringify({ format: WB_FORMAT, version: WB_VERSION, exportedAt: new Date().toISOString(), workbook: wb }, null, 2)
}

export function parseWorkbookFile(text: string): Workbook {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('JSON invalide')
  }
  const rec = data as { format?: string; version?: number; workbook?: unknown }
  if (!rec || rec.format !== WB_FORMAT || !rec.workbook) throw new Error('format non reconnu (attendu: classeur Skouar Taol)')
  const w = rec.workbook as Workbook
  if (!w || typeof w !== 'object' || !Array.isArray(w.sheets) || w.sheets.length === 0) throw new Error('classeur invalide (aucune feuille)')
  for (const sh of w.sheets) {
    if (!sh || typeof sh.id !== 'string' || typeof sh.name !== 'string' || typeof sh.cells !== 'object' || sh.cells === null) {
      throw new Error('feuille invalide')
    }
  }
  if (typeof w.activeSheetId !== 'string' || !w.sheets.some((s) => s.id === w.activeSheetId)) throw new Error('feuille active invalide')
  return { ...w, id: uid() }
}

export function wbSizeBytes(wb: Workbook): number {
  return new Blob([JSON.stringify(wb)]).size
}

export interface WbVersion {
  at: number
  label: string
  wb: Workbook
}

export function diffWorkbooks(a: Workbook, b: Workbook): { sheet: string; key: string; before: string; after: string }[] {
  const out: { sheet: string; key: string; before: string; after: string }[] = []
  const sheetsA = new Map(a.sheets.map((s) => [s.id, s]))
  for (const sb of b.sheets) {
    const sa = sheetsA.get(sb.id)
    const keys = new Set([...Object.keys(sa?.cells ?? {}), ...Object.keys(sb.cells)])
    for (const k of keys) {
      const ca = sa?.cells[k]
      const cb = sb.cells[k]
      const ta = ca ? JSON.stringify({ v: ca.v ?? null, f: ca.f ?? null, s: ca.s ?? null }) : ''
      const tb = cb ? JSON.stringify({ v: cb.v ?? null, f: cb.f ?? null, s: cb.s ?? null }) : ''
      if (ta !== tb) {
        out.push({ sheet: sb.name, key: k, before: ca ? cellText(ca) : '(vide)', after: cb ? cellText(cb) : '(vide)' })
      }
    }
  }
  return out
}

function cellText(c: Cell): string {
  if (c.f !== undefined) return `=${c.f}`
  return fmtDisplay(c.v ?? null)
}

export function csvParse(text: string): string[][] {
  const t = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const first = t.split('\n', 1)[0] ?? ''
  const sep = first.includes(';') ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let inQ = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (inQ) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          cur += '"'
          i++
        } else inQ = false
      } else cur += ch
    } else if (ch === '"') inQ = true
    else if (ch === sep) {
      row.push(cur)
      cur = ''
    } else if (ch === '\n') {
      row.push(cur)
      rows.push(row)
      row = []
      cur = ''
    } else cur += ch
  }
  if (cur !== '' || row.length > 0) {
    row.push(cur)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

export function csvToSheet(name: string, text: string): Sheet {
  const rows = csvParse(text)
  const sh: Sheet = { id: uid(), name, cells: {} }
  let maxC = 0
  rows.forEach((r, ri) => {
    r.forEach((raw, ci) => {
      const t = raw.trim()
      if (t === '') return
      sh.cells[keyOf(ci, ri)] = parseInput(t)
      maxC = Math.max(maxC, ci)
    })
  })
  const used = usedRange(sh)
  for (let c = 0; c <= Math.max(maxC, used.maxC); c++) sh.widths = { ...(sh.widths ?? {}), [c]: autoWidthPx(sh, c) }
  return sh
}

export function csvFileName(sheetName: string, ext: string): string {
  const d = new Date().toISOString().slice(0, 10)
  return `taol-${safeFileName(sheetName)}-${d}.${ext}`
}
