import { useDismiss } from '../../shared/useDismiss'
import { useId, useState } from 'react'
import type { CellValue, Column, Database } from './types'
import { cellDisplay, statusColor, type DbRef } from './fields'

export default function CellEditor({
  col,
  value,
  db,
  allDbs,
  onChange
}: {
  col: Column
  value: CellValue
  db: Database
  allDbs: DbRef[]
  onChange: (v: CellValue) => void
}) {
  const [multiOpen, setMultiOpen] = useState(false)
  const multiKey = useId()
  useDismiss(multiKey, multiOpen, () => setMultiOpen(false))

  switch (col.type) {
    case 'checkbox':
      return (
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
        />
      )
    case 'number':
      return (
        <input
          type="number"
          className="db-cell-input"
          value={value == null ? '' : String(value)}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
      )
    case 'date':
      return (
        <input
          type="date"
          className="db-cell-input"
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
        />
      )
    case 'select':
    case 'status': {
      const opts = col.options ?? []
      const sel = (
        <>
          <select
            className="db-select db-cell-select"
            value={typeof value === 'string' ? value : ''}
            style={
              col.type === 'status' && typeof value === 'string' && value
                ? { backgroundColor: statusColor(col, value), color: '#fff', border: 'none' }
                : undefined
            }
            onChange={(e) => onChange(e.target.value || null)}
          >
            <option value="">—</option>
            {opts.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
          <input
            className="db-cell-input"
            list={`opts-${col.id}`}
            placeholder="+ option…"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                onChange(e.currentTarget.value.trim())
                e.currentTarget.value = ''
              }
            }}
          />
          <datalist id={`opts-${col.id}`}>
            {opts.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </>
      )
      return sel
    }
    case 'multi': {
      const arr = Array.isArray(value) ? value : []
      const opts = col.options ?? []
      const toggle = (o: string) =>
        onChange(arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o])
      return (
        <span className="db-multi-wrap">
          {arr.map((v) => (
            <span key={v} className="tag-chip" style={{ backgroundColor: statusColor(col, v) }}>
              {v}
            </span>
          ))}
          <button className="db-btn" data-pop={multiKey} aria-expanded={multiOpen} onClick={() => setMultiOpen((o) => !o)}>
            +
          </button>
          {multiOpen && (
            <span className="db-multi-pop" data-pop={multiKey}>
              {(opts.length ? opts : arr).map((o) => (
                <label key={o} className="db-multi-opt">
                  <input type="checkbox" checked={arr.includes(o)} onChange={() => toggle(o)} />
                  {o}
                </label>
              ))}
              <input
                className="db-input"
                placeholder="nouvelle option + Entrée"
                onKeyDown={(e) => {
                  const v = e.currentTarget.value.trim()
                  if (e.key === 'Enter' && v) {
                    onChange([...new Set([...arr, v])])
                    e.currentTarget.value = ''
                  }
                }}
              />
            </span>
          )}
        </span>
      )
    }
    case 'relation': {
      const target = allDbs.find((d) => d.id === col.relationDbId)
      const rows = target?.db.rows ?? []
      const relPrimary = target ? target.db.columns.find((c) => c.type === 'text') ?? target.db.columns[0] : undefined
      return (
        <select
          className="db-select db-cell-select"
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">—</option>
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {relPrimary ? cellDisplay(r.cells[relPrimary.id]) || 'Sans titre' : r.id}
            </option>
          ))}
        </select>
      )
    }
    default:
      return (
        <input
          className="db-cell-input"
          type={col.type === 'email' ? 'email' : col.type === 'url' || col.type === 'phone' ? 'text' : 'text'}
          placeholder={col.type === 'url' ? 'https://…' : col.type === 'email' ? '…@…' : col.type === 'phone' ? '+33…' : col.type === 'location' ? 'Adresse…' : ''}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
        />
      )
  }
}
