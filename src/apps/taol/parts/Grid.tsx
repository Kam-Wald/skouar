import { useEffect, useRef } from 'react'
import { indexToCol, keyOf, type Sheet } from '../models'
import { fmtWithStyle, coveredBy, type Cell, type ViewState } from '../logic'
import { selContains, type Sel } from '../grid'
import { borderCss, cfRuleAt, cfStyle, sparkPct, textCss } from '../format'
import FnHint from './FnHint'
import { completeFn, fnPrefixAt, suggestFns } from '../fnmeta'

interface Props {
  sheet: Sheet
  view: ViewState
  displayRows: number[]
  activeCell: string
  sel: Sel | null
  multi: Sel[]
  edit: { key: string; text: string } | null
  maxC: number
  maxR: number
  onCellClick: (key: string, e: React.MouseEvent) => void
  onCellDbl: (key: string) => void
  onColClick: (c: number) => void
  onRowClick: (r: number) => void
  onColMenu: (c: number) => void
  onRowMenu: (r: number) => void
  onEditChange: (text: string) => void
  valList?: string[]
  printHide?: (c: number, r: number) => boolean
  onEditCommit: () => void
  onEditCancel: () => void
  onKeyDown: (e: React.KeyboardEvent) => void
}

const DEF_COL_W = 76
const DEF_ROW_H = 27
const HEAD_H = 26
const HEAD_W = 46

export function gridOffsets(sh: Sheet): { colLeft: (c: number) => number; rowTop: (r: number) => number } {
  const widths = sh.widths ?? {}
  const rowHeights = sh.rowHeights ?? {}
  return {
    colLeft: (c: number): number => {
      let x = HEAD_W
      for (let i = 0; i < c; i++) x += widths[i] ?? DEF_COL_W
      return x
    },
    rowTop: (r: number): number => {
      let y = HEAD_H
      for (let i = 0; i < r; i++) y += rowHeights[i] ?? DEF_ROW_H
      return y
    }
  }
}

function showOf(cell: Cell | undefined): string {
  if (!cell) return ''
  if (cell.v !== undefined && cell.v !== null && typeof cell.v === 'object') return `#${cell.v.e}`
  return fmtWithStyle(cell.v ?? null, cell.s)
}

export default function Grid(props: Props): JSX.Element {
  const { sheet, view, displayRows, activeCell, sel, multi, edit, maxC, valList, printHide } = props
  const boxes = sel ? [sel, ...multi] : []
  const hiddenCols = sheet.hiddenCols ?? {}
  const widths = sheet.widths ?? {}
  const rowHeights = sheet.rowHeights ?? {}
  const freeze = view.freeze ?? null
  const visibleCols: number[] = []
  for (let c = 0; c <= maxC; c++) if (!hiddenCols[c]) visibleCols.push(c)
  const { colLeft, rowTop } = gridOffsets(sheet)
  const wrapRef = useRef<HTMLDivElement>(null)
  const wasEditing = useRef(false)
  useEffect(() => {
    if (wasEditing.current && !edit) wrapRef.current?.focus()
    wasEditing.current = !!edit
  }, [edit])
  const activeCellDef = sheet.cells[activeCell]
  const activeText = activeCellDef ? showOf(activeCellDef) : ''
  return (
    <div
      ref={wrapRef}
      className="tl-grid-wrap"
      tabIndex={0}
      role="grid"
      aria-label="Grille de la feuille"
      aria-rowcount={displayRows.length + 1}
      aria-colcount={visibleCols.length + 1}
      aria-activedescendant={`tl-cell-${activeCell}`}
      onKeyDown={props.onKeyDown}
    >
      <span className="tl-sr" role="status" aria-live="polite">
        {`Cellule ${activeCell}${activeText ? ` : ${activeText}` : ' vide'}`}
      </span>
      <table className="tl-grid">
        <thead>
          <tr role="row">
            <th className="tl-corner" aria-hidden="true" />
            {visibleCols.map((c) => (
              <th key={c} role="columnheader" style={{ width: widths[c] ?? DEF_COL_W, position: 'sticky', top: 0, zIndex: freeze ? 4 : 2 }} className="tl-colth">
                <div className="tl-header-controls">
                  <button
                    type="button"
                    tabIndex={-1}
                    className={`tl-colhead${sel && c >= sel.c1 && c <= sel.c2 ? ' sel' : ''}`}
                    aria-label={`Colonne ${indexToCol(c)}`}
                    onClick={() => props.onColClick(c)}
                  >
                    {indexToCol(c)}
                  </button>
                  <button type="button" tabIndex={-1} className="tl-mini" aria-label={`Menu colonne ${indexToCol(c)}`} onClick={() => props.onColMenu(c)}>
                    ▼
                  </button>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {displayRows.map((r) => (
            <tr key={r} role="row" style={{ height: rowHeights[r] ?? DEF_ROW_H }}>
              <th role="rowheader" style={{ position: 'sticky', left: 0, zIndex: freeze ? 3 : 1 }} className="tl-rowth">
                <div className="tl-header-controls">
                  <button
                    type="button"
                    tabIndex={-1}
                    className={`tl-rowhead${sel && r >= sel.r1 && r <= sel.r2 ? ' sel' : ''}`}
                    aria-label={`Ligne ${r + 1}`}
                    onClick={() => props.onRowClick(r)}
                  >
                    {r + 1}
                  </button>
                  <button type="button" tabIndex={-1} className="tl-mini" aria-label={`Menu ligne ${r + 1}`} onClick={() => props.onRowMenu(r)}>
                    ▼
                  </button>
                </div>
              </th>
              {visibleCols.map((c) => {
                const key = keyOf(c, r)
                const cover = coveredBy(sheet, c, r)
                if (cover && cover !== key) return null
                const mbox = cover ? sheet.merged?.[cover] : undefined
                const isActive = activeCell === key
                const isSel = selContains(boxes, c, r)
                const cell = sheet.cells[key]
                const frozen = freeze && c <= freeze.c && r <= freeze.r
                const cfRule = cfRuleAt(sheet, c, r)
                const tdStyle: React.CSSProperties = { width: widths[c] ?? DEF_COL_W, ...borderCss(cell?.s?.borders) }
                const btnStyle: React.CSSProperties = { ...textCss(cell?.s) }
                if (cfRule) Object.assign(btnStyle, cfStyle(sheet, cfRule, c, r))
                if (frozen) {
                  tdStyle.position = 'sticky'
                  tdStyle.left = colLeft(c)
                  tdStyle.top = rowTop(r)
                  tdStyle.zIndex = 2
                }
                const spark = cell?.s?.spark && typeof cell?.v === 'number' ? sparkPct(sheet, c, cell.v) : null
                return (
                  <td key={c} role="gridcell" style={tdStyle} colSpan={mbox ? mbox.c2 - mbox.c1 + 1 : undefined} rowSpan={mbox ? mbox.r2 - mbox.r1 + 1 : undefined} className={`${frozen ? 'tl-frozen' : ''}${printHide && printHide(c, r) ? ' tl-print-hide' : ''}`}>
                    {edit && edit.key === key ? (
                      <span className="tl-editwrap">
                        <input
                          className="tl-celledit"
                          aria-label={`Édition cellule ${key}`}
                          value={edit.text}
                          autoFocus
                          list={valList && valList.length ? 'taol-datalist' : undefined}
                          onChange={(e) => props.onEditChange(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              props.onEditCommit()
                            } else if (e.key === 'Escape') {
                              e.preventDefault()
                              props.onEditCancel()
                            } else if (e.key === 'Tab') {
                              const items = suggestFns(fnPrefixAt(edit.text))
                              if (items.length) {
                                e.preventDefault()
                                props.onEditChange(completeFn(edit.text, items[0].name))
                              }
                            }
                          }}
                          onBlur={props.onEditCommit}
                        />
                        <FnHint text={edit.text} onPick={(next) => props.onEditChange(next)} />
                      </span>
                    ) : (
                      <button
                        type="button"
                        id={`tl-cell-${key}`}
                        tabIndex={-1}
                        className={`tl-cell${isActive ? ' active' : ''}${isSel ? ' sel' : ''}`}
                        aria-label={`Cellule ${key}`}
                        aria-selected={isActive}
                        style={btnStyle}
                        onClick={(e) => props.onCellClick(key, e)}
                        onDoubleClick={() => props.onCellDbl(key)}
                      >
                        {showOf(cell)}
                        {spark !== null && (
                          <span className="tl-spark" aria-hidden="true">
                            <span style={{ width: `${spark}%` }} />
                          </span>
                        )}
                        {cell?.s?.comment && (
                          <span className="tl-comment-mark" title={cell.s.comment}>
                            💬
                          </span>
                        )}
                      </button>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
