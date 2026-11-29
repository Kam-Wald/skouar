import { useEffect, useMemo, useState } from 'react'
import AppShell from '../../shared/AppShell'
import { notify } from '../../shared/notify'
import { apps } from '../registry'
import { cellDisplay, indexToCol, keyOf, parseKey, type Sheet, type Workbook } from './models'
import {
  createWorkbook,
  loadState,
  saveWorkbookDebounced,
  setActiveWb
} from './store'

const app = apps.find((a) => a.id === 'taol')!

const fmtTime = (t: number): string =>
  new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

export default function TaolApp(): JSX.Element {
  const [wbs, setWbs] = useState<Workbook[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [toast, setToast] = useState('')

  useEffect(() => {
    void loadState()
      .then((st) => {
        setWbs(st.wbs)
        setActiveId(st.activeId)
        if (st.failed) notify('Lecture impossible — état neuf en mémoire, rien n’est écrasé')
      })
      .catch(() => notify('Lecture impossible — état neuf en mémoire, rien n’est écrasé'))
  }, [])

  useEffect(() => {
    const on = (e: Event) => setToast((e as CustomEvent<string>).detail ?? '')
    window.addEventListener('skouar:toast', on)
    return () => window.removeEventListener('skouar:toast', on)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(t)
  }, [toast])

  const wb = wbs.find((w) => w.id === activeId) ?? wbs[0]
  const sheet: Sheet | undefined = wb ? wb.sheets.find((s) => s.id === wb.activeSheetId) ?? wb.sheets[0] : undefined

  const { maxC, maxR, grid } = useMemo(() => {
    let mc = 7
    let mr = 9
    const map = new Map<string, string>()
    if (sheet) {
      for (const [k, c] of Object.entries(sheet.cells)) {
        const p = parseKey(k)
        if (!p) continue
        if (p.col > mc) mc = p.col
        if (p.row > mr) mr = p.row
        map.set(keyOf(p.col, p.row), cellDisplay(c))
      }
    }
    return { maxC: mc, maxR: mr, grid: map }
  }, [sheet])

  const patchWb = (patch: Partial<Workbook>): void => {
    if (!wb) return
    const next = { ...wb, ...patch }
    setWbs((prev) => prev.map((w) => (w.id === next.id ? next : w)))
    saveWorkbookDebounced(next)
    setSavedAt(Date.now())
  }

  const onPickCell = (key: string): void => {
    patchWb({ activeCell: key })
  }

  const onPickSheet = (id: string): void => {
    patchWb({ activeSheetId: id, activeCell: 'A1' })
  }

  const onSelectWb = (id: string): void => {
    setActiveId(id)
    void setActiveWb(id)
  }

  const onNewWb = async (): Promise<void> => {
    const w = await createWorkbook('Nouveau classeur')
    setWbs((prev) => [...prev, w])
    setActiveId(w.id)
    await setActiveWb(w.id)
    notify(`Classeur « ${w.name} » créé`)
  }

  return (
    <AppShell appId="taol" appName="Taol" logo={app.logo!} mainClass="blocs-main tl-main">
      <div className="tl-top">
        <select aria-label="Classeur actif" value={wb?.id ?? ''} onChange={(e) => onSelectWb(e.target.value)}>
          {wbs.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <button type="button" className="db-btn" aria-label="Nouveau classeur" onClick={() => void onNewWb()}>
          + Nouveau classeur
        </button>
      </div>
      {sheet ? (
        <div className="tl-grid-wrap">
          <table className="tl-grid">
            <thead>
              <tr>
                <th className="tl-corner" aria-hidden="true" />
                {Array.from({ length: maxC + 1 }, (_, c) => (
                  <th key={c}>
                    <button type="button" className="tl-colhead" aria-label={`Colonne ${indexToCol(c)}`}>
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
                    <button type="button" className="tl-rowhead" aria-label={`Ligne ${r + 1}`}>
                      {r + 1}
                    </button>
                  </th>
                  {Array.from({ length: maxC + 1 }, (_, c) => {
                    const key = keyOf(c, r)
                    return (
                      <td key={c}>
                        <button
                          type="button"
                          className={`tl-cell${wb?.activeCell === key ? ' active' : ''}`}
                          aria-label={`Cellule ${key}`}
                          onClick={() => onPickCell(key)}
                        >
                          {grid.get(key) ?? ''}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="tl-muted">Aucun classeur.</p>
      )}
      <div className="tl-tabs" role="tablist" aria-label="Feuilles du classeur">
        {wb?.sheets.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={sheet?.id === s.id}
            className={`tl-tab${sheet?.id === s.id ? ' active' : ''}`}
            aria-label={`Feuille ${s.name}`}
            onClick={() => onPickSheet(s.id)}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div className="tl-status">
        <span>Cellule {wb?.activeCell ?? '—'}</span>
        {savedAt && <span>sauvegardé à {fmtTime(savedAt)}</span>}
      </div>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </AppShell>
  )
}
