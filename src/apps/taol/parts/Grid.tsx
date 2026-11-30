import { indexToCol, keyOf, type Sheet } from '../models'
import { displayOf, selContains, type Sel } from '../grid'

interface Props {
  sheet: Sheet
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
  onEditChange: (text: string) => void
  onEditCommit: () => void
  onEditCancel: () => void
  onKeyDown: (e: React.KeyboardEvent) => void
}

export default function Grid(props: Props): JSX.Element {
  const { sheet, activeCell, sel, multi, edit, maxC, maxR } = props
  const boxes = sel ? [sel, ...multi] : []
  return (
    <div className="tl-grid-wrap" tabIndex={0} role="grid" aria-label="Grille de la feuille" onKeyDown={props.onKeyDown}>
      <table className="tl-grid">
        <thead>
          <tr>
            <th className="tl-corner" aria-hidden="true" />
            {Array.from({ length: maxC + 1 }, (_, c) => (
              <th key={c}>
                <button
                  type="button"
                  className={`tl-colhead${sel && c >= sel.c1 && c <= sel.c2 ? ' sel' : ''}`}
                  aria-label={`Colonne ${indexToCol(c)}`}
                  onClick={() => props.onColClick(c)}
                >
                  {indexToCol(c)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: maxR + 1 }, (_, r) => (
            <tr key={r}>
              <th>
                <button
                  type="button"
                  className={`tl-rowhead${sel && r >= sel.r1 && r <= sel.r2 ? ' sel' : ''}`}
                  aria-label={`Ligne ${r + 1}`}
                  onClick={() => props.onRowClick(r)}
                >
                  {r + 1}
                </button>
              </th>
              {Array.from({ length: maxC + 1 }, (_, c) => {
                const key = keyOf(c, r)
                const isActive = activeCell === key
                const isSel = selContains(boxes, c, r)
                const cell = sheet.cells[key]
                return (
                  <td key={c}>
                    {edit && edit.key === key ? (
                      <input
                        className="tl-celledit"
                        aria-label={`Édition cellule ${key}`}
                        value={edit.text}
                        autoFocus
                        onChange={(e) => props.onEditChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            props.onEditCommit()
                          } else if (e.key === 'Escape') {
                            e.preventDefault()
                            props.onEditCancel()
                          }
                        }}
                        onBlur={props.onEditCommit}
                      />
                    ) : (
                      <button
                        type="button"
                        className={`tl-cell${isActive ? ' active' : ''}${isSel ? ' sel' : ''}`}
                        aria-label={`Cellule ${key}`}
                        aria-selected={isActive}
                        onClick={(e) => props.onCellClick(key, e)}
                        onDoubleClick={() => props.onCellDbl(key)}
                      >
                        {displayOf(cell)}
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
