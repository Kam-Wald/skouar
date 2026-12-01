import './database.css'
import CellEditor from './CellEditor'
import { useMemo, useRef, useState, type DragEvent } from 'react'
import type { AggType, CellValue, Column, Database, PropType, Row, ViewType } from './types'
import { createColumn, createRow, exportCsv, fromCsv, type CsvPreview, csvPreview } from './databaseModel'
import {
  BoardView,
  CalendarView,
  ChartView,
  FeedView,
  GalleryView,
  ListView,
  TimelineView
} from './dbViews'
import GanttView from './GanttView'
import {
  cellDisplay,
  computedCell,
  type DbRef
} from './fields'

import { compareCells, matchCell, OPERATORS, PROP_LABELS, PROP_TYPES } from './databaseFilters'

interface Props {
  db: Database
  title: string
  onTitle: (t: string) => void
  onChange: (db: Database) => void
  allDbs: DbRef[]
  onImport: (db: Database) => void
}

export default function DatabaseView({ db, title, onTitle, onChange, allDbs, onImport }: Props) {
  const [tablePage, setTablePage] = useState(0)
  const [preview, setPreview] = useState<CsvPreview | null>(null)
  const [csvError, setCsvError] = useState('')
  const [filterCol, setFilterCol] = useState('')
  const [filterOp, setFilterOp] = useState('')
  const [filterVal, setFilterVal] = useState('')
  const [sortCol, setSortCol] = useState('')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [colForm, setColForm] = useState(false)
  const [colName, setColName] = useState('')
  const [colType, setColType] = useState<PropType>('text')
  const [colOpts, setColOpts] = useState('')
  const [colFormula, setColFormula] = useState('')
  const [colRelDb, setColRelDb] = useState('')
  const [colRollupDb, setColRollupDb] = useState('')
  const [colRollupCol, setColRollupCol] = useState('')
  const [colRollupAgg, setColRollupAgg] = useState<'count' | 'sum' | 'avg' | 'min' | 'max'>('sum')
  const colDragId = useRef<string | null>(null)
  const [colOverId, setColOverId] = useState<string | null>(null)

  const patch = (p: Partial<Database>) => onChange({ ...db, ...p })
  const view: ViewType = db.view && db.view !== 'map' ? db.view : 'table'

  const switchView = (v: ViewType) => {
    const extra: Partial<Database> = { view: v }
    if (v === 'board' && !db.groupBy) {
      const g =
        db.columns.find((c) => c.type === 'select' || c.type === 'status') ??
        db.columns.find((c) => c.type === 'text')
      if (g) extra.groupBy = g.id
    }
    patch(extra)
  }

  const submitColumn = () => {
    const name = colName.trim()
    if (!name) return
    const col = createColumn(name, colType)
    if (['select', 'multi', 'status'].includes(colType)) {
      col.options = colOpts.split(',').map((s) => s.trim()).filter(Boolean)
    }
    if (colType === 'formula') col.formula = colFormula
    if (colType === 'relation') col.relationDbId = colRelDb || undefined
    if (colType === 'rollup') {
      col.relationDbId = colRollupDb || undefined
      col.rollupColId = colRollupCol || undefined
      col.rollupAgg = colRollupAgg
    }
    patch({ columns: [...db.columns, col] })
    setColForm(false)
    setColName('')
    setColType('text')
    setColOpts('')
    setColFormula('')
    setColRelDb('')
    setColRollupDb('')
    setColRollupCol('')
  }

  const addRow = () => patch({ rows: [...db.rows, createRow(db.columns)] })

  const updateCell = (rowId: string, colId: string, value: CellValue) =>
    patch({
      rows: db.rows.map((r) =>
        r.id === rowId
          ? { ...r, updatedAt: Date.now(), cells: { ...r.cells, [colId]: value } }
          : r
      )
    })

  const deleteRow = (rowId: string) =>
    patch({ rows: db.rows.filter((r) => r.id !== rowId) })

  const renameColumn = (colId: string, name: string) =>
    patch({ columns: db.columns.map((c) => (c.id === colId ? { ...c, name } : c)) })

  const deleteColumn = (colId: string) =>
    patch({ columns: db.columns.filter((c) => c.id !== colId) })

  const moveColumn = (id: string, targetId: string) => {
    if (id === targetId) return
    const idx = db.columns.findIndex((c) => c.id === id)
    const tidx = db.columns.findIndex((c) => c.id === targetId)
    if (idx < 0 || tidx < 0) return
    const columns = [...db.columns]
    const [c] = columns.splice(idx, 1)
    columns.splice(tidx, 0, c)
    patch({ columns })
  }

  const colDragProps = (id: string) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      colDragId.current = id
      e.dataTransfer.effectAllowed = 'move'
    },
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      setColOverId(id)
    },
    onDragLeave: () => setColOverId(null),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setColOverId(null)
      const dragged = colDragId.current ?? e.dataTransfer.getData('text/plain')
      colDragId.current = null
      if (dragged) moveColumn(dragged, id)
    }
  })

  const aggOptions = (c: Column): { v: AggType; label: string }[] => {
    const base: { v: AggType; label: string }[] = [
      { v: 'countAll', label: 'Compter tout' },
      { v: 'count', label: 'Compter (non vides)' }
    ]
    if (c.type === 'number') return [...base, { v: 'sum', label: 'Somme' }, { v: 'avg', label: 'Moyenne' }, { v: 'min', label: 'Min' }, { v: 'max', label: 'Max' }]
    if (c.type === 'checkbox') return [...base, { v: 'checked', label: 'Cochées' }]
    return base
  }

  const aggValue = (c: Column, agg: AggType | undefined): string => {
    if (!agg) return ''
    const vals = db.rows.map((r) => r.cells[c.id])
    const nonEmpty = vals.filter((v) => v != null && cellDisplay(v) !== '')
    switch (agg) {
      case 'countAll': return String(db.rows.length)
      case 'count': return String(nonEmpty.length)
      case 'checked': return String(vals.filter((v) => v === true).length)
      case 'sum': return String(nonEmpty.reduce<number>((a, v) => a + Number(v ?? 0), 0))
      case 'avg': {
        const nums = nonEmpty.map(Number).filter((n) => !Number.isNaN(n))
        return nums.length ? String(Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100) : '—'
      }
      case 'min': return String(nonEmpty.length ? Math.min(...nonEmpty.map(Number)) : '—')
      case 'max': return String(nonEmpty.length ? Math.max(...nonEmpty.map(Number)) : '—')
      default: return ''
    }
  }

  const setAgg = (colId: string, agg: AggType | undefined) => {
    const aggs = { ...(db.aggs ?? {}) }
    if (agg) aggs[colId] = agg
    else delete aggs[colId]
    patch({ aggs })
  }

  const filterColumn = db.columns.find((c) => c.id === filterCol)
  const filterNeedsValue =
    filterColumn && filterColumn.type !== 'checkbox' && filterOp

  const visibleRows = useMemo(() => {
    let rows: Row[] = db.rows
    if (filterColumn && filterOp) {
      rows = rows.filter((r) =>
        matchCell(computedCell(db, r, filterColumn, allDbs), filterColumn.type, filterOp, filterVal)
      )
    }
    if (sortCol) {
      const sc = db.columns.find((c) => c.id === sortCol)
      if (sc) {
        rows = [...rows].sort(
          (a, b) =>
            compareCells(computedCell(db, a, sc, allDbs), computedCell(db, b, sc, allDbs)) *
            (sortDir === 'asc' ? 1 : -1)
        )
      }
    }
    return rows
  }, [db, allDbs, filterColumn, filterOp, filterVal, sortCol, sortDir])

  const lastTablePage = Math.max(0, Math.ceil(visibleRows.length / 100) - 1)
  const currentTablePage = Math.min(tablePage, lastTablePage)
  const tableRows = visibleRows.slice(currentTablePage * 100, currentTablePage * 100 + 100)
  const rollupDb = allDbs.find((d) => d.id === colRollupDb)

  return (
    <div className="db" onFocus={(e) => e.stopPropagation()}>
      <input
        className="db-title"
        value={title}
        placeholder="Nom de la base de données"
        onChange={(e) => onTitle(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <div className="db-toolbar">
        <label>Importer un CSV
          <input type="file" accept=".csv,text/csv" onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            try {
              setCsvError('')
              setPreview(csvPreview(file.name, await file.text()))
            } catch (error) {
              setCsvError(error instanceof Error ? error.message : 'CSV illisible')
            }
          }}/>
        </label>
        <button type="button" className="db-btn" onClick={() => exportCsv(db, visibleRows, allDbs)}>Exporter la vue en CSV</button>
        {csvError && <p role="alert">{csvError}</p>}
        {preview && <section aria-label="Aperçu de l’import CSV">
          <p>{preview.rows.length} ligne(s) · {preview.columns.map((column) => `${column.name} (${column.type})`).join(', ')}</p>
          <button type="button" className="db-btn" onClick={() => {
            onImport(fromCsv(preview))
            setPreview(null)
          }}>Créer la base importée</button>
          <button type="button" className="db-btn" onClick={() => setPreview(null)}>Annuler l’import</button>
        </section>}
        <label>Vues enregistrées <select value={db.savedViewId ?? ''} onChange={(event) => {
          const saved = db.savedViews?.find((item) => item.id === event.target.value)
          if (saved) {
            patch({ ...saved.config, savedViewId: saved.id })
            setSortCol(saved.sortCol)
            setSortDir(saved.sortDir)
            setFilterCol(saved.filterCol)
            setFilterOp(saved.filterOp)
            setFilterVal(saved.filterVal)
          }
        }}>
          <option value="">Choisir une vue</option>
          {db.savedViews?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <button type="button" className="db-btn" onClick={() => {
          const id = createColumn('', 'id').id
          const { groupBy, chartAgg, aggs, ganttStart, ganttEnd } = db
          patch({ savedViewId: id, savedViews: [...db.savedViews ?? [], {
            id, name: `${view} · ${(db.savedViews?.length ?? 0) + 1}`,
            config: { view, groupBy, chartAgg, aggs, ganttStart, ganttEnd },
            sortCol, sortDir, filterCol, filterOp, filterVal
          }] })
        }}>Enregistrer la vue</button>
        <select
          className="db-select"
          value={view}
          onChange={(e) => switchView(e.target.value as ViewType)}
          title="Changer de vue"
        >
          <option value="table">▦ Tableau</option>
          <option value="board">▮ Board</option>
          <option value="gallery">▤ Galerie</option>
          <option value="calendar">▦ Calendrier</option>
          <option value="list">☰ Liste</option>
          <option value="timeline">🕒 Chronologie</option>
          <option value="feed">📰 Fil d'actus</option>
          <option value="chart">📊 Graphique</option>
          <option value="gantt">🗓 Frise (Gantt)</option>
        </select>
        {view === 'board' && (
          <select
            className="db-select"
            value={db.groupBy ?? ''}
            onChange={(e) => patch({ groupBy: e.target.value || undefined })}
            title="Colonne de groupement"
          >
            <option value="">Grouper par…</option>
            {db.columns
              .filter((c) => ['select', 'status', 'multi', 'text'].includes(c.type))
              .map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
          </select>
        )}
        <button className="db-btn" onClick={addRow}>
          + Ligne
        </button>
        <span className="db-type">{db.rows.length} ligne(s)</span>
        <button className="db-btn" onClick={() => setColForm(true)}>
          + Colonne
        </button>
        <select
          className="db-select"
          value={filterCol}
          onChange={(e) => {
            setFilterCol(e.target.value)
            setFilterOp('')
            setFilterVal('')
          }}
        >
          <option value="">Filtrer…</option>
          {db.columns.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {filterColumn && (
          <select
            className="db-select"
            value={filterOp}
            onChange={(e) => setFilterOp(e.target.value)}
          >
            <option value="">opérateur…</option>
            {(OPERATORS[filterColumn.type] ?? OPERATORS.text).map((o) => (
              <option key={o.op} value={o.op}>{o.label}</option>
            ))}
          </select>
        )}
        {filterNeedsValue && (
          <input
            className="db-input"
            type={filterColumn?.type === 'number' ? 'number' : filterColumn?.type === 'date' ? 'date' : 'text'}
            value={filterVal}
            onChange={(e) => setFilterVal(e.target.value)}
            placeholder="valeur…"
          />
        )}
        <select
          className="db-select"
          value={sortCol}
          onChange={(e) => setSortCol(e.target.value)}
        >
          <option value="">Trier…</option>
          {db.columns.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {sortCol && (
          <button className="db-btn" onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}>
            {sortDir === 'asc' ? '↑ croissant' : '↓ décroissant'}
          </button>
        )}
      </div>
      {colForm && (
        <div className="db-col-form">
          <input
            className="db-input"
            placeholder="Nom de la colonne"
            value={colName}
            autoFocus
            onChange={(e) => setColName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitColumn()
              if (e.key === 'Escape') setColForm(false)
            }}
          />
          <select
            className="db-select"
            value={colType}
            onChange={(e) => setColType(e.target.value as PropType)}
          >
            {PROP_TYPES.map((t) => (
              <option key={t} value={t}>{PROP_LABELS[t]}</option>
            ))}
          </select>
          {['select', 'multi', 'status'].includes(colType) && (
            <input
              className="db-input"
              placeholder="Options séparées par des virgules"
              value={colOpts}
              onChange={(e) => setColOpts(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitColumn() }}
            />
          )}
          {colType === 'formula' && (
            <input
              className="db-input"
              placeholder="Formule : {Prix} * {Quantité}"
              value={colFormula}
              onChange={(e) => setColFormula(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitColumn() }}
            />
          )}
          {colType === 'relation' && (
            <select className="db-select" value={colRelDb} onChange={(e) => setColRelDb(e.target.value)}>
              <option value="">Lier à une BDD…</option>
              {allDbs.filter((d) => d.id !== db.id).map((d) => (
                <option key={d.id} value={d.id}>{d.db.title || 'Sans titre'}</option>
              ))}
            </select>
          )}
          {colType === 'rollup' && (
            <>
              <select className="db-select" value={colRollupDb} onChange={(e) => { setColRollupDb(e.target.value); setColRollupCol('') }}>
                <option value="">BDD source…</option>
                {allDbs.filter((d) => d.id !== db.id).map((d) => (
                  <option key={d.id} value={d.id}>{d.db.title || 'Sans titre'}</option>
                ))}
              </select>
              <select className="db-select" value={colRollupCol} onChange={(e) => setColRollupCol(e.target.value)} disabled={!rollupDb}>
                <option value="">Champ…</option>
                {(rollupDb?.db.columns ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <select className="db-select" value={colRollupAgg} onChange={(e) => setColRollupAgg(e.target.value as typeof colRollupAgg)}>
                <option value="sum">somme</option>
                <option value="avg">moyenne</option>
                <option value="min">min</option>
                <option value="max">max</option>
                <option value="count">compte</option>
              </select>
            </>
          )}
          <button className="db-btn" onClick={submitColumn}>Ajouter</button>
          <button className="db-btn" onClick={() => setColForm(false)}>Annuler</button>
        </div>
      )}
      {view === 'table' && (
        <div className="db-scroll">
          <table className="db-table">
            <thead>
              <tr>
                {db.columns.map((c) => (
                  <th key={c.id} className={colOverId === c.id ? 'drag-over' : ''} {...colDragProps(c.id)}>
                    <input
                      className="db-col-name"
                      value={c.name}
                      onChange={(e) => renameColumn(c.id, e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                    />
                    <span className="db-type">{PROP_LABELS[c.type]}</span>
                    <button className="db-col-del" title="Supprimer la colonne" onClick={() => deleteColumn(c.id)}>×</button>
                  </th>
                ))}
                <th className="db-row-del-head" />
              </tr>
            </thead>
            <tbody>
              {tableRows.map((r) => (
                <tr key={r.id}>
                  {db.columns.map((c) => (
                    <td key={c.id}>
                      {['formula', 'rollup', 'created', 'edited', 'id'].includes(c.type) ? (
                        <span className="db-readonly">{cellDisplay(computedCell(db, r, c, allDbs))}</span>
                      ) : (
                        <CellEditor
                          col={c}
                          value={r.cells[c.id] ?? null}
                          db={db}
                          allDbs={allDbs}
                          onChange={(v) => updateCell(r.id, c.id, v)}
                        />
                      )}
                    </td>
                  ))}
                  <td>
                    <button className="db-row-del" title="Supprimer la ligne" onClick={() => deleteRow(r.id)}>×</button>
                  </td>
                </tr>
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td className="db-empty" colSpan={db.columns.length + 1}>
                    Aucune ligne — <button className="db-btn" onClick={addRow}>＋ Nouvelle ligne</button>
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                {db.columns.map((c) => (
                  <td key={c.id} className="db-agg-cell">
                    <select
                      className="db-select"
                      value={db.aggs?.[c.id] ?? ''}
                      onChange={(e) => setAgg(c.id, (e.target.value || undefined) as AggType | undefined)}
                      title="Calcul sur cette colonne"
                    >
                      <option value="">—</option>
                      {aggOptions(c).map((o) => (
                        <option key={o.v} value={o.v}>{o.label}</option>
                      ))}
                    </select>
                    {db.aggs?.[c.id] && <span className="db-agg-val">= {aggValue(c, db.aggs[c.id])}</span>}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          </table>
          {lastTablePage > 0 && <nav aria-label="Pagination de la table">
            <button type="button" className="db-btn" disabled={currentTablePage === 0} onClick={() => setTablePage(currentTablePage - 1)}>Page précédente</button>
            <span role="status"> Page {currentTablePage + 1} / {lastTablePage + 1} </span>
            <button type="button" className="db-btn" disabled={currentTablePage >= lastTablePage} onClick={() => setTablePage(currentTablePage + 1)}>Page suivante</button>
          </nav>}
        </div>
      )}
      {view === 'board' && <BoardView db={db} rows={visibleRows} onUpdateCell={updateCell} onPatch={patch} />}
      {view === 'gallery' && <GalleryView db={db} rows={visibleRows} onUpdateCell={updateCell} onPatch={patch} />}
      {view === 'calendar' && <CalendarView db={db} rows={visibleRows} onUpdateCell={updateCell} onPatch={patch} />}
      {view === 'list' && <ListView db={db} rows={visibleRows} onUpdateCell={updateCell} onPatch={patch} />}
      {view === 'timeline' && <TimelineView db={db} rows={visibleRows} onUpdateCell={updateCell} onPatch={patch} />}
      {view === 'feed' && <FeedView db={db} rows={visibleRows} onUpdateCell={updateCell} onPatch={patch} />}
      {view === 'chart' && <ChartView db={db} rows={visibleRows} onUpdateCell={updateCell} onPatch={patch} />}
      {view === 'gantt' && <GanttView db={db} rows={visibleRows} onPatch={patch} />}
    </div>
  )
}
