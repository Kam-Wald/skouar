import { cellDisplay } from './fields'
import type { CellValue, PropType } from './types'

export const PROP_LABELS: Record<PropType, string> = {
  text: 'Texte',
  number: 'Nombre',
  select: 'Sélection',
  multi: 'Multi-sélection',
  date: 'Date',
  checkbox: 'Case',
  url: 'URL',
  email: 'E-mail',
  phone: 'Téléphone',
  status: 'Statut',
  formula: 'Formule',
  relation: 'Relation',
  rollup: 'Rollup',
  location: 'Lieu',
  id: 'ID unique',
  created: 'Créé le',
  edited: 'Modifié le'
}

export const PROP_TYPES: PropType[] = [
  'text', 'number', 'select', 'multi', 'date', 'checkbox', 'status',
  'url', 'email', 'phone', 'location', 'formula', 'relation', 'rollup',
  'id', 'created', 'edited'
]

export const OPERATORS: Record<string, { op: string; label: string }[]> = {
  text: [
    { op: 'contains', label: 'contient' },
    { op: 'is', label: 'est' }
  ],
  number: [
    { op: 'eq', label: '=' },
    { op: 'gt', label: '>' },
    { op: 'lt', label: '<' }
  ],
  date: [
    { op: 'eq', label: '=' },
    { op: 'gt', label: 'après' },
    { op: 'lt', label: 'avant' }
  ],
  select: [{ op: 'is', label: 'est' }],
  multi: [{ op: 'is', label: 'contient' }],
  status: [{ op: 'is', label: 'est' }],
  checkbox: [
    { op: 'checked', label: 'cochée' },
    { op: 'unchecked', label: 'non cochée' }
  ]
}

export function matchCell(cell: CellValue, type: string, op: string, val: string): boolean {
  if (type === 'checkbox') return op === 'checked' ? cell === true : cell !== true
  if (type === 'multi') {
    const arr = Array.isArray(cell) ? cell : []
    return arr.includes(val)
  }
  if (type === 'number') {
    const n = Number(cell)
    const v = Number(val)
    if (cell == null || Number.isNaN(n) || Number.isNaN(v)) return false
    if (op === 'eq') return n === v
    if (op === 'gt') return n > v
    return n < v
  }
  if (type === 'date') {
    const a = typeof cell === 'string' ? cell : ''
    if (!a) return false
    if (op === 'eq') return a === val
    if (op === 'gt') return a > val
    return a < val
  }
  const s = cellDisplay(cell)
  if (op === 'is') return s === val
  return s.toLowerCase().includes(val.toLowerCase())
}

export function compareCells(a: CellValue, b: CellValue): number {
  const sa = cellDisplay(a)
  const sb = cellDisplay(b)
  if (sa === '' && sb === '') return 0
  if (sa === '') return 1
  if (sb === '') return -1
  const na = Number(sa)
  const nb = Number(sb)
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb
  return sa.localeCompare(sb)
}
