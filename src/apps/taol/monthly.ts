import { indexToCol, keyOf, usedRange, type CellValue, type Sheet } from './logic'
import { cellDisplay } from './models'

export interface MonthAgg {
  key: string
  label: string
  total: number
  rows: number[]
}

export interface MonthlyIgnored {
  row: number
  reason: 'date invalide' | 'montant invalide'
}

export interface MonthlyResult {
  months: MonthAgg[]
  ignored: MonthlyIgnored[]
  dateColLabel: string
  amountColLabel: string
}

/** Date : serial Excel (nombre) ou chaîne « JJ/MM/AAAA », « AAAA-MM-JJ »… */
export function parseFrDate(v: CellValue | undefined): number | null {
  if (v === undefined || v === null) return null
  if (typeof v === 'number' && isFinite(v)) {
    const ms = Math.round((v - 25569) * 86400000)
    return ms > 0 && ms < 4102444800000 ? ms : null
  }
  if (typeof v === 'string') {
    const t = v.trim()
    let m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(t)
    if (m) {
      const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
      return isNaN(d.getTime()) ? null : d.getTime()
    }
    m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t)
    if (m) {
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
      return isNaN(d.getTime()) ? null : d.getTime()
    }
  }
  return null
}

/** Montant : nombre, ou chaîne « 12,5 » / « 12.5 » (format français accepté). */
export function parseAmount(v: CellValue | undefined): number | null {
  if (v === undefined || v === null || typeof v === 'boolean' || typeof v === 'object') return null
  if (typeof v === 'number') return isFinite(v) ? v : null
  const n = Number(v.trim().replace(/\s/g, '').replace(',', '.'))
  return isFinite(n) ? n : null
}

export function monthKeyOf(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })
}

export function colLabel(sh: Sheet, col: number): string {
  const head = sh.cells[keyOf(col, 0)]
  const t = head ? cellDisplay(head) : ''
  return t || `Colonne ${indexToCol(col)}`
}

/** Agrège les totaux par mois entre une colonne de dates et une colonne de montants. */
export function aggregateMonthly(sh: Sheet, dateCol: number, amountCol: number, onlyRows?: number[]): MonthlyResult {
  const used = usedRange(sh)
  const rows = (onlyRows ?? Array.from({ length: used.maxR + 1 }, (_, r) => r)).filter((r) => r > 0)
  const byMonth = new Map<string, MonthAgg>()
  const ignored: MonthlyIgnored[] = []
  for (const r of rows) {
    const dv = parseFrDate(sh.cells[keyOf(dateCol, r)]?.v)
    const av = parseAmount(sh.cells[keyOf(amountCol, r)]?.v)
    if (dv === null) {
      ignored.push({ row: r, reason: 'date invalide' })
      continue
    }
    if (av === null) {
      ignored.push({ row: r, reason: 'montant invalide' })
      continue
    }
    const key = monthKeyOf(dv)
    const agg = byMonth.get(key) ?? { key, label: monthLabel(key), total: 0, rows: [] }
    agg.total += av
    agg.rows.push(r)
    byMonth.set(key, agg)
  }
  const months = [...byMonth.values()].sort((a, b) => (a.key < b.key ? -1 : 1))
  return { months, ignored, dateColLabel: colLabel(sh, dateCol), amountColLabel: colLabel(sh, amountCol) }
}

export function fmtMoney(n: number): string {
  return `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
}
