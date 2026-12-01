import { uid } from '../../shared/db'
import { csvParse } from '../taol/wbfile'
import { cellDisplay, computedCell, type DbRef } from './fields'
import type { CellValue, Column, Database, PropType, Row } from './types'

export const createColumn = (name: string, type: PropType): Column =>
  ({ id: uid(), name, type, options: type === 'select' ? [] : undefined })

export const createRow = (columns: Column[]): Row => ({
  id: uid(),
  cells: Object.fromEntries(columns.map((column) => [column.id, column.type === 'checkbox' ? false : null])),
  createdAt: Date.now()
})

export interface CsvPreview {
  title: string
  columns: Column[]
  rows: string[][]
}

export function csvPreview(filename: string, text: string): CsvPreview {
  const [header, ...rows] = csvParse(text)
  if (!header?.length) throw new Error('CSV vide')
  const width = Math.max(header.length, ...rows.map((row) => row.length))
  const columns = Array.from({ length: width }, (_, index) => {
    const values = rows.map((row) => row[index]?.trim() ?? '').filter(Boolean)
    const type = values.length && values.every((value) => /^-?\d+(?:[.,]\d+)?$/.test(value)) ? 'number'
      : values.length && values.every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) ? 'date' : 'text'
    return createColumn(header[index]?.trim() || `Colonne ${index + 1}`, type)
  })
  return { title: filename.replace(/\.csv$/i, '') || 'Import CSV', rows, columns }
}

export function fromCsv(preview: CsvPreview): Database {
  return {
    id: uid(), title: preview.title, columns: preview.columns,
    rows: preview.rows.map((row) => ({
      id: uid(), createdAt: Date.now(),
      cells: Object.fromEntries(preview.columns.map((column, index): [string, CellValue] => {
        const value = row[index] ?? ''
        return [column.id, value === '' ? null : column.type === 'number' ? Number(value.replace(',', '.')) : value]
      }))
    }))
  }
}

export function exportCsv(db: Database, rows: Row[], references: DbRef[]): void {
  const quote = (text: string) => `"${text.replaceAll('"', '""')}"`
  const contents = [
    db.columns.map((column) => quote(column.name)),
    ...rows.map((row) => db.columns.map((column) => quote(cellDisplay(computedCell(db, row, column, references)))))
  ].map((cells) => cells.join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', contents], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${db.title.replace(/[^\p{L}\p{N} _-]/gu, '_') || 'Karneto'}.csv`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
