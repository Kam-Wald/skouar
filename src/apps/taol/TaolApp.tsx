import { useEffect, useMemo, useRef, useState } from 'react'
import AppShell from '../../shared/AppShell'
import { notify } from '../../shared/notify'
import { useDismiss } from '../../shared/useDismiss'
import { apps } from '../registry'
import { keyOf, parseKey, type Sheet, type Workbook } from './models'
import { parseInput, recalcWorkbook } from './logic'
import {
  boxCells,
  boxOfKey,
  copyClip,
  displayOf,
  fillDown,
  formulaText,
  fillRight,
  gridDims,
  gotoKey,
  moveBox,
  normBox,
  pasteClip,
  pasteTsv,
  pushSnap,
  redoSnap,
  statusSel,
  undoSnap,
  type Clip,
  type Sel
} from './grid'
import { createWorkbook, loadState, saveWorkbookDebounced, setActiveWb, uid } from './store'
import Grid from './parts/Grid'
import FormulaBar from './parts/FormulaBar'
import StatusBar, { type StatusMode } from './parts/StatusBar'

const app = apps.find((a) => a.id === 'taol')!

export default function TaolApp(): JSX.Element {
  const [wbs, setWbs] = useState<Workbook[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [toast, setToast] = useState('')
  const [sel, setSel] = useState<Sel | null>(null)
  const [multi, setMulti] = useState<Sel[]>([])
  const [edit, setEdit] = useState<{ key: string; text: string } | null>(null)
  const [past, setPast] = useState<Workbook[]>([])
  const [future, setFuture] = useState<Workbook[]>([])
  const [clip, setClip] = useState<Clip | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [gotoOpen, setGotoOpen] = useState(false)
  const [gotoQ, setGotoQ] = useState('')
  const [specOpen, setSpecOpen] = useState(false)
  const [statusMode, setStatusMode] = useState<StatusMode>('somme')
  const anchorRef = useRef<Sel | null>(null)
  useDismiss('taolgoto', gotoOpen, () => setGotoOpen(false))
  useDismiss('taolpaste', pasteOpen, () => setPasteOpen(false))
  useDismiss('taolspec', specOpen, () => setSpecOpen(false))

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
  const activeCell = wb?.activeCell ?? 'A1'
  const activeBox = boxOfKey(activeCell)
  const dims = useMemo(() => (sheet ? gridDims(sheet) : { maxC: 7, maxR: 9 }), [sheet])
  const boxes = sel ? [sel, ...multi] : activeBox ? [activeBox] : []

  const commitWb = (next: Workbook): void => {
    setWbs((prev) => prev.map((w) => (w.id === next.id ? next : w)))
    saveWorkbookDebounced(next)
    setSavedAt(Date.now())
  }

  const mutateSheet = (fn: (sh: Sheet) => void): Workbook | null => {
    if (!wb || !sheet) return null
    const np = pushSnap(past, future, wb)
    setPast(np.past)
    setFuture(np.future)
    const nextSheet = { ...sheet, cells: { ...sheet.cells } }
    fn(nextSheet)
    const next: Workbook = { ...wb, sheets: wb.sheets.map((s) => (s.id === sheet.id ? nextSheet : s)) }
    recalcWorkbook(next)
    commitWb(next)
    return next
  }

  const commitCell = (key: string, text: string): void => {
    const next = mutateSheet((sh) => {
      if (text.trim() === '') delete sh.cells[key]
      else sh.cells[key] = parseInput(text)
    })
    if (next) {
      const b = boxOfKey(key)
      if (b) setSel(b)
      commitWb({ ...next, activeCell: key })
      setEdit(null)
    }
  }

  const onCellClick = (key: string, e: React.MouseEvent): void => {
    const b = boxOfKey(key)
    if (!b) return
    if (e.ctrlKey || e.metaKey) {
      setMulti((prev) => (prev.some((x) => x.c1 === b.c1 && x.r1 === b.r1 && x.c2 === b.c2 && x.r2 === b.r2) ? prev.filter((x) => !(x.c1 === b.c1 && x.r1 === b.r1)) : [...prev, b]))
      anchorRef.current = b
    } else if (e.shiftKey && anchorRef.current) {
      setSel(normBox(anchorRef.current.c1, anchorRef.current.r1, b.c2, b.r2))
      setMulti([])
    } else {
      setSel(b)
      setMulti([])
      anchorRef.current = b
    }
    commitWb({ ...wb!, activeCell: key })
    setEdit(null)
  }

  const onColClick = (c: number): void => {
    const b = normBox(c, 0, c, dims.maxR)
    setSel(b)
    setMulti([])
    anchorRef.current = b
  }

  const onRowClick = (r: number): void => {
    const b = normBox(0, r, dims.maxC, r)
    setSel(b)
    setMulti([])
    anchorRef.current = b
  }

  const doUndo = (): void => {
    if (!wb) return
    const r = undoSnap(past, future, wb)
    if (r) {
      setPast(r.past)
      setFuture(r.future)
      commitWb(r.wb)
    }
  }

  const doRedo = (): void => {
    if (!wb) return
    const r = redoSnap(past, future, wb)
    if (r) {
      setPast(r.past)
      setFuture(r.future)
      commitWb(r.wb)
    }
  }

  const doCopy = (cut: boolean): void => {
    if (!sheet || !sel) return
    setClip(copyClip(sheet, sel))
    if (cut) {
      mutateSheet((sh) => {
        for (const { key } of boxCells(sh, sel)) delete sh.cells[key]
      })
    }
    notify(cut ? 'Couper' : 'Copier')
  }

  const doPaste = (mode: 'all' | 'values' | 'formulas' | 'styles'): void => {
    if (!sheet || !sel || !clip) return
    mutateSheet((sh) => pasteClip(sh, sel, clip, mode))
    setSpecOpen(false)
    notify('Coller')
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (edit) return
    if (!wb || !sheet) return
    const mod = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    if (mod && k === 'z' && !e.shiftKey) {
      e.preventDefault()
      doUndo()
      return
    }
    if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) {
      e.preventDefault()
      doRedo()
      return
    }
    if (mod && k === 'c') {
      e.preventDefault()
      doCopy(false)
      return
    }
    if (mod && k === 'x') {
      e.preventDefault()
      doCopy(true)
      return
    }
    if (mod && k === 'v') {
      e.preventDefault()
      if (clip && sel) doPaste('all')
      else setPasteOpen(true)
      return
    }
    if (mod && k === 'd') {
      e.preventDefault()
      if (sel) mutateSheet((sh) => fillDown(sh, sel))
      return
    }
    if (mod && k === 'r') {
      e.preventDefault()
      if (sel) mutateSheet((sh) => fillRight(sh, sel))
      return
    }
    if ((mod && k === 'g') || e.key === 'F5') {
      e.preventDefault()
      setGotoOpen(true)
      return
    }
    if (mod && e.key === ';') {
      e.preventDefault()
      const d = new Date()
      commitCell(activeCell, e.shiftKey ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : d.toISOString().slice(0, 10))
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      setEdit({ key: activeCell, text: formulaText(sheet.cells[activeCell]) })
      return
    }
    if (e.key === 'Escape') {
      setMulti([])
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      mutateSheet((sh) => {
        for (const b of boxes) for (const { key } of boxCells(sh, b)) delete sh.cells[key]
      })
      return
    }
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1]
    }
    if (arrows[e.key]) {
      e.preventDefault()
      const [dc, dr] = arrows[e.key]
      const base = sel ?? activeBox
      if (base) {
        const nb = moveBox(base, dc, dr, dims.maxC + 1, dims.maxR + 1)
        setSel(nb)
        const key = keyOf(nb.c1, nb.r1)
        commitWb({ ...wb, activeCell: key })
      }
      return
    }
    if (!mod && !e.altKey && e.key.length === 1) {
      e.preventDefault()
      setEdit({ key: activeCell, text: e.key })
    }
  }

  const fbarText = edit ? edit.text : formulaText(sheet?.cells[activeCell])
  const onFbarChange = (v: string): void => {
    setEdit({ key: activeCell, text: v })
  }
  const status = sheet ? statusSel(sheet, boxes) : { nb: 0, somme: 0, moyenne: null }

  const onNewSheet = (): void => {
    if (!wb) return
    const sh: Sheet = { id: uid(), name: `Feuil ${wb.sheets.length + 1}`, cells: {} }
    const next: Workbook = { ...wb, sheets: [...wb.sheets, sh], activeSheetId: sh.id, activeCell: 'A1' }
    setPast((p) => [...p, JSON.parse(JSON.stringify(wb))].slice(-100))
    setFuture([])
    commitWb(next)
    setSel(boxOfKey('A1'))
    notify(`Feuille « ${sh.name} » ajoutée`)
  }

  const onSelectWb = (id: string): void => {
    setActiveId(id)
    void setActiveWb(id)
    setSel(null)
    setMulti([])
    setPast([])
    setFuture([])
  }

  const onNewWb = async (): Promise<void> => {
    const w = await createWorkbook('Nouveau classeur')
    setWbs((prev) => [...prev, w])
    setActiveId(w.id)
    await setActiveWb(w.id)
    setSel(boxOfKey('A1'))
    notify(`Classeur « ${w.name} » créé`)
  }

  const onPickSheet = (id: string): void => {
    if (!wb) return
    commitWb({ ...wb, activeSheetId: id, activeCell: 'A1' })
    setSel(boxOfKey('A1'))
    setEdit(null)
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
        <button type="button" className="db-btn" aria-label="Copier la sélection" onClick={() => doCopy(false)}>
          Copier
        </button>
        <button type="button" className="db-btn" aria-label="Coller la sélection" onClick={() => (clip && sel ? doPaste('all') : setPasteOpen(true))}>
          Coller
        </button>
        <button type="button" className="db-btn" aria-label="Coller du texte (TSV/CSV)" onClick={() => setPasteOpen(true)}>
          Coller du texte…
        </button>
        <button type="button" className="db-btn" aria-label="Coller spécial" onClick={() => setSpecOpen((o) => !o)} disabled={!clip || !sel}>
          Coller spécial…
        </button>
        {specOpen && (
          <div className="kd-pop" data-pop="taolspec" role="menu">
            <button type="button" role="menuitem" aria-label="Coller les valeurs uniquement" onClick={() => doPaste('values')}>
              Valeurs uniquement
            </button>
            <button type="button" role="menuitem" aria-label="Coller les formules uniquement" onClick={() => doPaste('formulas')}>
              Formules uniquement
            </button>
            <button type="button" role="menuitem" aria-label="Coller la mise en forme uniquement" onClick={() => doPaste('styles')}>
              Mise en forme uniquement
            </button>
          </div>
        )}
      </div>
      <FormulaBar
        cellKey={activeCell}
        text={fbarText}
        onChange={onFbarChange}
        onCommit={() => {
          if (edit) commitCell(edit.key, edit.text)
          else setEdit(null)
        }}
        onCancel={() => setEdit(null)}
      />
      {sheet ? (
        <Grid
          sheet={sheet}
          activeCell={activeCell}
          sel={sel}
          multi={multi}
          edit={edit}
          maxC={dims.maxC}
          maxR={dims.maxR}
          onCellClick={onCellClick}
          onColClick={onColClick}
          onRowClick={onRowClick}
          onEditChange={(v) => setEdit((ed) => (ed ? { ...ed, text: v } : { key: activeCell, text: v }))}
          onCellDbl={(key) => setEdit({ key, text: formulaText(sheet.cells[key]) })}
          onEditCommit={() => edit && commitCell(edit.key, edit.text)}
          onEditCancel={() => setEdit(null)}
          onKeyDown={onKeyDown}
        />
      ) : (
        <p className="tl-muted">Aucun classeur.</p>
      )}
      {gotoOpen && (
        <div className="kd-pop tl-pop" data-pop="taolgoto" role="dialog" aria-label="Atteindre une cellule">
          <input
            aria-label="Atteindre une cellule"
            placeholder="B12…"
            value={gotoQ}
            autoFocus
            onChange={(e) => setGotoQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const key = gotoKey(gotoQ)
                if (key) {
                  setSel(boxOfKey(key))
                  if (wb) commitWb({ ...wb, activeCell: key })
                  setGotoOpen(false)
                }
              }
            }}
          />
          <button type="button" className="db-btn" aria-label="Aller à la cellule" onClick={() => {
            const key = gotoKey(gotoQ)
            if (key) {
              setSel(boxOfKey(key))
              if (wb) commitWb({ ...wb, activeCell: key })
              setGotoOpen(false)
            }
          }}>
            Aller
          </button>
        </div>
      )}
      {pasteOpen && (
        <div className="kd-pop tl-pop" data-pop="taolpaste" role="dialog" aria-label="Coller du texte (TSV/CSV)">
          <p className="tl-muted">Collez ici du texte copié depuis un autre tableur (TSV/CSV) :</p>
          <textarea aria-label="Texte à coller (TSV/CSV)" value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={5} />
          <button
            type="button"
            className="db-btn primary"
            aria-label="Coller le texte dans la grille"
            onClick={() => {
              if (sheet && sel) {
                mutateSheet((sh) => {
                  pasteTsv(sh, sel, pasteText)
                })
                notify('Texte collé dans la grille')
              }
              setPasteOpen(false)
              setPasteText('')
            }}
          >
            Coller
          </button>
        </div>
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
        <button type="button" className="tl-tab" aria-label="Nouvelle feuille" onClick={onNewSheet}>
          +
        </button>
      </div>
      <StatusBar
        cellKey={activeCell}
        status={status}
        mode={statusMode}
        savedAt={savedAt}
        onCycleMode={() => setStatusMode((m) => (m === 'somme' ? 'moyenne' : m === 'moyenne' ? 'nb' : 'somme'))}
      />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </AppShell>
  )
}
