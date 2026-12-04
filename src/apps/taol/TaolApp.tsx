import { useEffect, useMemo, useRef, useState } from 'react'
import '../../styles/09-taol.css'
import AppShell from '../../shared/AppShell'
import ColorSwatches from '../../shared/ColorSwatches'
import { notify } from '../../shared/notify'
import { useDismiss } from '../../shared/useDismiss'
import { apps } from '../registry'
import type { AppCommands } from '../../shared/cmdbar'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { indexToCol, keyOf, parseKey, type Sheet, type Workbook } from './models'
import {
  applyBorders,
  csvExport,
  applyStyle,
  columnValues,
  coveredBy,
  deleteColsWb,
  deleteRowsWb,
  emptyView,
  insertColsWb,
  insertRowsWb,
  mergeCells,
  parseInput,
  chartData,
  recalcWorkbook,
  replaceCells,
  searchCells,
  setColWidth,
  toggleHidden,
  unhideAll,
  unmergeAt,
  usedRange,
  viewRows,
  type BorderSpec,
  type Box,
  type ChartObj,
  type ChartType,
  type CfOp,
  type CfRule,
  type StylePatch,
  type ViewState
} from './logic'
import {
  addSheet,
  nextSheetName,
  autoWidthCol,
  cycleSort,
  deleteSheet,
  duplicateSheet,
  renameSheet,
  setFilterAll,
  setSortCriteria,
  toggleFilterValue,
  viewOf
} from './views'
import {
  boxCells,
  boxOfKey,
  copyClip,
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
import { CLEAR_PATCH, GRID_FONTS, QUICK_STYLES, loadGridFont, saveGridFont } from './format'
import { insertRef } from './fnmeta'
import { createWorkbook, deleteWorkbook, duplicateWorkbook, importWorkbook, listVersions, loadPreRestore, loadState, pushVersion, renameWorkbook, retrySave, savePreRestore, saveWorkbookDebounced, setActiveWb, uid, type StoredVersion } from './store'
import { useWbSave } from './parts/useWbSave'
import { csvFileName, csvToSheet, diffWorkbooks, parseWorkbookFile, safeFileName, serializeWorkbook, wbSizeBytes } from './wbfile'
import { snapshotBeforeImport } from '../../shared/backup'
import Grid, { DEF_COL_W, HEAD_W, gridOffsets } from './parts/Grid'
import ChartView from './parts/ChartView'
import MonthlyPanel from './parts/MonthlyPanel'
import FormatBar from './parts/FormatBar'
import FormulaBar from './parts/FormulaBar'
import StatusBar, { type StatusMode } from './parts/StatusBar'

const app = apps.find((a) => a.id === 'taol')!

export default function TaolApp(): JSX.Element {
  const [wbs, setWbs] = useState<Workbook[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const { savedAtById, saveStatusById } = useWbSave()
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
  const [colMenu, setColMenu] = useState<number | null>(null)
  const [rowMenu, setRowMenu] = useState<number | null>(null)
  const colMenuRef = useRef<HTMLDivElement>(null)
  const rowMenuRef = useRef<HTMLDivElement>(null)
  const menuViaKey = useRef(false)
  useEffect(() => {
    if (menuViaKey.current && colMenu !== null) {
      colMenuRef.current?.focus()
      menuViaKey.current = false
    }
  }, [colMenu])
  useEffect(() => {
    if (menuViaKey.current && rowMenu !== null) {
      rowMenuRef.current?.focus()
      menuViaKey.current = false
    }
  }, [rowMenu])
  const [sheetMenu, setSheetMenu] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [armedDel, setArmedDel] = useState<string | null>(null)
  const [zoom, setZoom] = useState<number>(() => Number(localStorage.getItem('skouar:taol:zoom')) || 1)
  const [commentOpen, setCommentOpen] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [borderCfg, setBorderCfg] = useState<BorderSpec>({ w: 1, style: 'solid', color: '#64748b' })
  const [cfTarget, setCfTarget] = useState<{ box?: Box; col?: number } | null>(null)
  const [cfDraft, setCfDraft] = useState<{ op: CfOp; value: string; value2: string; bg: string; kind: 'bg' | 'databar' }>({ op: '>', value: '', value2: '', bg: '#fee2e2', kind: 'bg' })
  const [quickOpen, setQuickOpen] = useState(false)
  const [gridFontOpen, setGridFontOpen] = useState(false)
  const [gridFont, setGridFont] = useState<{ family: string; size: number }>(() => loadGridFont())
  const [valFor, setValFor] = useState<number | null>(null)
  const [valText, setValText] = useState('')
  const [search, setSearch] = useState<{ q: string; rep: string; idx: number; showRep: boolean; scope: 'feuille' | 'classeur'; matches: { sheetId: string; col: number; row: number }[] } | null>(null)
  const [chartOpen, setChartOpen] = useState(false)
  const [monthlyOpen, setMonthlyOpen] = useState(false)
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [chartDraft, setChartDraft] = useState<{ type: ChartType; title: string; header: boolean; firstColLabels: boolean; seriesInRows: boolean }>({ type: 'line', title: '', header: true, firstColLabels: true, seriesInRows: false })
  const chartDrag = useRef<{ id: string; dx: number; dy: number } | null>(null)
  const [wbsOpen, setWbsOpen] = useState(false)
  const [wbRenameOpen, setWbRenameOpen] = useState(false)
  const [wbRenameVal, setWbRenameVal] = useState('')
  const [armedWbDel, setArmedWbDel] = useState(false)
  const importRef = useRef<HTMLInputElement | null>(null)
  const csvRef = useRef<HTMLInputElement | null>(null)
  const [verOpen, setVerOpen] = useState(false)
  const [versions, setVersions] = useState<StoredVersion[]>([])
  const [preRestore, setPreRestore] = useState<StoredVersion | null>(null)
  const [verConfirm, setVerConfirm] = useState<StoredVersion | null>(null)
  const [printOpen, setPrintOpen] = useState(false)
  const [printOpts, setPrintOpts] = useState<{ orientation: 'portrait' | 'landscape'; fit: boolean; repeatHeader: boolean; zone: boolean }>({ orientation: 'portrait', fit: true, repeatHeader: true, zone: false })
  const [printZone, setPrintZone] = useState<Sel | null>(null)
  const [ribbonOpen, setRibbonOpen] = useState(() => typeof matchMedia !== 'function' || !matchMedia('(max-width: 640px)').matches)
  const [ribbonTab, setRibbonTab] = useState<'accueil' | 'insertion' | 'donnees' | 'style' | 'affichage'>('accueil')
  const L = colMenu !== null ? indexToCol(colMenu) : ''
  const anchorRef = useRef<Sel | null>(null)
  const pickRef = useRef<string | null>(null)
  useDismiss('taolcolmenu', colMenu !== null, () => setColMenu(null))
  useDismiss('taolrowmenu', rowMenu !== null, () => setRowMenu(null))
  useDismiss('taolsheetmenu', sheetMenu !== null, () => setSheetMenu(null))
  useDismiss('taolgoto', gotoOpen, () => setGotoOpen(false))
  useDismiss('taolpaste', pasteOpen, () => setPasteOpen(false))
  useDismiss('taolspec', specOpen, () => setSpecOpen(false))
  useDismiss('taolcomment', commentOpen, () => setCommentOpen(false))
  useDismiss('taolcf', cfTarget !== null, () => setCfTarget(null))
  useDismiss('taolquick', quickOpen, () => setQuickOpen(false))
  useDismiss('taolgridfont', gridFontOpen, () => setGridFontOpen(false))
  useDismiss('taolval', valFor !== null, () => setValFor(null))
  useDismiss('taolsearch', search !== null, () => setSearch(null))
  useDismiss('taolchart', chartOpen, () => setChartOpen(false))
  useDismiss('taolwbs', wbsOpen, () => setWbsOpen(false))
  useDismiss('taolwbrename', wbRenameOpen, () => setWbRenameOpen(false))
  useDismiss('taolver', verOpen, () => { setVerOpen(false); setVerConfirm(null) })
  useDismiss('taolprint', printOpen, () => setPrintOpen(false))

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
  const gridZone = useRef<HTMLDivElement>(null)
  const [gridWidth, setGridWidth] = useState(0)
  const [additionalRows, setAdditionalRows] = useState<{ sheetId: string; lastRow: number } | null>(null)
  const sheetId = sheet?.id
  useEffect(() => {
    if (!gridZone.current || typeof ResizeObserver === 'undefined') return
    const resize = new ResizeObserver(([entry]) => { if (entry) setGridWidth(entry.contentRect.width) })
    resize.observe(gridZone.current)
    return () => resize.disconnect()
  }, [sheetId])
  const dims = useMemo(() => {
    const hidden = Object.values(sheet?.hiddenCols ?? {}).filter(Boolean).length
    const maxC = Math.max(25, Math.ceil((gridWidth / zoom - HEAD_W) / DEF_COL_W) - 1 + hidden)
    const lastRow = additionalRows?.sheetId === sheetId ? additionalRows?.lastRow ?? 39 : 39
    const maxR = Math.max(lastRow, activeBox?.r1 ?? 0)
    return sheet ? gridDims(sheet, Math.max(maxC, activeBox?.c1 ?? 0), maxR) : { maxC, maxR }
  }, [sheet, sheetId, gridWidth, zoom, additionalRows, activeBox?.c1, activeBox?.r1])
  const boxes = sel ? [sel, ...multi] : activeBox ? [activeBox] : []
  const view: ViewState = sheet ? viewOf(sheet) : emptyView()
  const displayRows = useMemo(() => {
    if (!sheet) return []
    const rows = viewRows(sheet, view)
    const used = usedRange(sheet)
    for (let r = used.maxR + 1; r <= dims.maxR; r++) if (!sheet.hiddenRows?.[r]) rows.push(r)
    return rows
  }, [sheet, view, dims.maxR])

  const patchSheet = (fn: (sh: Sheet) => void): void => {
    if (!wb || !sheet) return
    const nextSheet = { ...sheet, cells: { ...sheet.cells } }
    fn(nextSheet)
    commitWb({ ...wb, sheets: wb.sheets.map((s) => (s.id === sheet.id ? nextSheet : s)) })
  }

  const mutateWb = (fn: (w: Workbook) => void): void => {
    if (!wb) return
    void pushVersion(wb.id, wb)
    const np = pushSnap(past, future, wb)
    setPast(np.past)
    setFuture(np.future)
    const next: Workbook = { ...wb, sheets: wb.sheets.map((s) => ({ ...s, cells: { ...s.cells } })) }
    fn(next)
    recalcWorkbook(next)
    commitWb(next)
  }

  const onZoom = (d: number): void => {
    const z = Math.min(2, Math.max(0.5, Math.round((zoom + d) * 100) / 100))
    setZoom(z)
    localStorage.setItem('skouar:taol:zoom', String(z))
  }

  const styleBox = sel ?? activeBox ?? { c1: 0, r1: 0, c2: 0, r2: 0 }
  const curStyle = sheet?.cells[activeCell]?.s

  const applyFmt = (patch: StylePatch): void => {
    mutateSheet((sh) => {
      applyStyle(sh, styleBox, patch)
    })
  }

  const openComment = (): void => {
    setCommentText(curStyle?.comment ?? '')
    setCommentOpen(true)
  }

  const commitComment = (): void => {
    const t = commentText.trim()
    applyFmt({ comment: t === '' ? null : t })
    setCommentOpen(false)
  }

  const canMerge = !!sel && !(sel.c1 === sel.c2 && sel.r1 === sel.r2)
  const mergedHere = !!(sheet && activeBox && coveredBy(sheet, activeBox.c1, activeBox.r1))

  const doMerge = (): void => {
    if (!canMerge) return
    mutateSheet((sh) => {
      mergeCells(sh, styleBox)
    })
    notify('Cellules fusionnées')
  }

  const doUnmerge = (): void => {
    if (!sheet || !activeBox) return
    mutateSheet((sh) => {
      unmergeAt(sh, activeBox.c1, activeBox.r1)
    })
    notify('Fusion supprimée')
  }

  const onBorders = (mode: 'all' | 'outer' | 'none'): void => {
    mutateSheet((sh) => {
      applyBorders(sh, styleBox, mode, borderCfg)
    })
  }

  const openCf = (): void => {
    if (!sheet || !activeBox) return
    const multi = sel && !(sel.c1 === sel.c2 && sel.r1 === sel.r2)
    setCfTarget(multi ? { box: styleBox } : { col: activeBox.c1 })
    setCfDraft({ op: '>', value: '', value2: '', bg: '#fee2e2', kind: 'bg' })
  }

  const saveCf = (): void => {
    if (!cfTarget) return
    const raw = cfDraft.value.trim()
    if (raw === '') {
      setCfTarget(null)
      return
    }
    const num = Number(raw)
    const value: number | string = /^\s*[+-]?[0-9]+([.,][0-9]+)?\s*$/.test(raw) && !Number.isNaN(num) ? num : raw
    mutateSheet((sh) => {
      const rule: CfRule = {
        ...(cfTarget.box ? { box: cfTarget.box } : { col: cfTarget.col! }),
        op: cfDraft.op,
        value,
        ...(cfDraft.op === 'between' && cfDraft.value2.trim() !== '' && !Number.isNaN(Number(cfDraft.value2)) ? { value2: Number(cfDraft.value2) } : {}),
        bg: cfDraft.bg,
        kind: cfDraft.kind
      }
      sh.cf = [
        ...(sh.cf ?? []).filter((r) => {
          const sameTarget = cfTarget.box
            ? !!r.box && r.box.c1 === cfTarget.box!.c1 && r.box.r1 === cfTarget.box!.r1 && r.box.c2 === cfTarget.box!.c2 && r.box.r2 === cfTarget.box!.r2
            : r.col === cfTarget.col && !r.box
          return !(sameTarget && r.op === rule.op)
        }),
        rule
      ]
    })
    setCfTarget(null)
    notify('Règle ajoutée')
  }

  const delCfRule = (rule: CfRule): void => {
    mutateSheet((sh) => {
      sh.cf = (sh.cf ?? []).filter((x) => x !== rule)
    })
  }

  const applyQuick = (patch: typeof CLEAR_PATCH): void => {
    applyFmt(patch)
    setQuickOpen(false)
    notify('Style appliqué')
  }

  const commitGridFont = (family: string, size: number): void => {
    const f = { family, size: Math.max(8, Math.min(24, Math.round(size))) }
    setGridFont(f)
    saveGridFont(f.family, f.size)
  }

  const saveValidation = (): void => {
    if (valFor === null) return
    const items = valText.split('\n').map((x) => x.trim()).filter(Boolean)
    const c = valFor
    mutateSheet((sh) => {
      sh.validations = { ...(sh.validations ?? {}) }
      if (items.length) sh.validations[c] = items
      else delete sh.validations[c]
    })
    setValFor(null)
    notify(items.length ? `Validation enregistrée (${items.length} valeurs)` : 'Validation supprimée')
  }

  const editPos = edit ? parseKey(edit.key) : null
  const valList = sheet && editPos ? sheet.validations?.[editPos.col] ?? columnValues(sheet, editPos.col).filter((v) => v !== '').slice(0, 50) : undefined

  interface SearchState { q: string; rep: string; idx: number; showRep: boolean; scope: 'feuille' | 'classeur'; matches: { sheetId: string; col: number; row: number }[] }

  const runSearch = (q: string, scope: 'feuille' | 'classeur', showRep: boolean, rep: string): void => {
    if (!wb || !sheet) return
    const matches: SearchState['matches'] =
      scope === 'classeur'
        ? wb.sheets.flatMap((sh) => searchCells(sh, q).map((m) => ({ sheetId: sh.id, col: m.col, row: m.row })))
        : searchCells(sheet, q).map((m) => ({ sheetId: sheet.id, col: m.col, row: m.row }))
    setSearch({ q, rep, idx: 0, showRep, scope, matches })
  }

  const openSearch = (rep: boolean): void => {
    runSearch('', 'feuille', rep, '')
  }

  const jumpTo = (i: number): void => {
    if (!search || !search.matches.length || !wb) return
    const m = search.matches[i % search.matches.length]
    const key = keyOf(m.col, m.row)
    const b = boxOfKey(key)
    if (m.sheetId !== wb.activeSheetId) {
      commitWb({ ...wb, activeSheetId: m.sheetId, activeCell: key })
    }
    if (b) setSel(b)
    commitWb({ ...wb, activeSheetId: m.sheetId, activeCell: key })
    setSearch({ ...search, idx: i + 1 })
  }

  const replaceCurrent = (): void => {
    if (!search || !search.q || !search.matches.length || !wb) return
    const m = search.matches[search.idx % search.matches.length]
    mutateWb((w) => {
      const sh = w.sheets.find((x) => x.id === m.sheetId)
      if (sh) replaceCells(sh, search.q, search.rep, { c1: m.col, r1: m.row, c2: m.col, r2: m.row })
    })
    notify('Occurrence remplacée')
    runSearch(search.q, search.scope, search.showRep, search.rep)
  }

  const replaceAllScope = (): void => {
    if (!search || !search.q || !wb) return
    let n = 0
    mutateWb((w) => {
      const targets = search.scope === 'classeur' ? w.sheets : w.sheets.filter((x) => x.id === w.activeSheetId)
      for (const sh of targets) n += replaceCells(sh, search.q, search.rep)
    })
    notify(`${n} remplacement(s)`)
    runSearch(search.q, search.scope, search.showRep, search.rep)
  }

  const canChart = !!sel && !(sel.c1 === sel.c2 && sel.r1 === sel.r2)

  const openChart = (): void => {
    if (!sheet || !canChart) return
    setChartDraft({ type: 'line', title: sheet.name, header: true, firstColLabels: true, seriesInRows: false })
    setChartOpen(true)
  }

  const addChart = (): void => {
    if (!sheet || !sel || !canChart) return
    const ch: ChartObj = {
      id: uid(),
      type: chartDraft.type,
      box: { ...sel },
      anchor: { col: sel.c1, row: sel.r2 + 1 },
      w: 420,
      h: 260,
      title: chartDraft.title.trim() || sheet.name,
      header: chartDraft.header,
      firstColLabels: chartDraft.firstColLabels,
      seriesInRows: chartDraft.seriesInRows
    }
    mutateSheet((sh) => {
      sh.charts = [...(sh.charts ?? []), ch]
    })
    setChartOpen(false)
    notify('Graphique ajouté')
  }

  const updateChart = (id: string, patch: Partial<ChartObj>): void => {
    mutateSheet((sh) => {
      sh.charts = (sh.charts ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c))
    })
  }

  const deleteChart = (id: string): void => {
    mutateSheet((sh) => {
      sh.charts = (sh.charts ?? []).filter((c) => c.id !== id)
    })
    notify('Graphique supprimé')
  }

  const startChartDrag = (e: React.MouseEvent, id: string): void => {
    if (!sheet) return
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const ch = sheet.charts?.find((c) => c.id === id)
    if (!ch) return
    const off = gridOffsets(sheet)
    const move = (ev: MouseEvent): void => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      chartDrag.current = { id, dx, dy }
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        const left = off.colLeft(ch.anchor.col) + dx
        const top = off.rowTop(ch.anchor.row) + dy
        let col = 0
        for (let c = 0; c <= dims.maxC; c++) if (off.colLeft(c) <= left) col = c
        let row = 0
        for (let r = 0; r <= dims.maxR; r++) if (off.rowTop(r) <= top) row = r
        updateChart(id, { anchor: { col, row } })
      }
    }
    const up = (): void => {
      chartDrag.current = null
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  const downloadBlob = (blob: Blob, filename: string): void => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      notify('Téléchargement indisponible dans cet environnement')
      return
    }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  const exportWb = (w: Workbook): void => {
    downloadBlob(new Blob([serializeWorkbook(w)], { type: 'application/json' }), `taol-classeur-${safeFileName(w.name)}-${new Date().toISOString().slice(0, 10)}.json`)
    notify(`Classeur « ${w.name} » exporté`)
  }

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      await snapshotBeforeImport()
      const text =
        typeof f.text === 'function'
          ? await f.text()
          : await new Promise<string>((res, rej) => {
              const fr = new FileReader()
              fr.onload = () => res(String(fr.result))
              fr.onerror = () => rej(fr.error)
              fr.readAsText(f)
            })
      const incoming = parseWorkbookFile(text)
      await importWorkbook(incoming)
      const st = await loadState()
      setWbs(st.wbs)
      setActiveId(incoming.id)
      await setActiveWb(incoming.id)
      setSel(boxOfKey('A1'))
      notify(`Classeur « ${incoming.name} » importé — nouveau classeur, rien d'écrasé (snapshot préalable créé)`)
    } catch (err) {
      notify(`Import impossible : ${(err as Error).message}`)
    }
  }

  const onRenameWb = (): void => {
    if (!wb) return
    const n = wbRenameVal.trim()
    if (n && n !== wb.name) {
      void renameWorkbook(wb.id, n)
      setWbs((prev) => prev.map((w) => (w.id === wb.id ? { ...w, name: n } : w)))
      notify(`Classeur renommé en « ${n} »`)
    }
    setWbRenameOpen(false)
  }

  const onDupWb = async (): Promise<void> => {
    if (!wb) return
    const copy = await duplicateWorkbook(wb.id)
    if (!copy) return
    setWbs((prev) => [...prev, copy])
    setActiveId(copy.id)
    await setActiveWb(copy.id)
    setSel(boxOfKey('A1'))
    notify(`Classeur « ${copy.name} » créé (copie)`)
  }

  const onDelWb = async (): Promise<void> => {
    if (!wb) return
    if (!armedWbDel) {
      setArmedWbDel(true)
      return
    }
    setArmedWbDel(false)
    const name = wb.name
    const rest = wbs.filter((w) => w.id !== wb.id)
    await deleteWorkbook(wb.id)
    setWbs(rest)
    const nid = rest[0]?.id ?? null
    setActiveId(nid)
    if (nid) await setActiveWb(nid)
    setSel(nid ? boxOfKey('A1') : null)
    setPast([])
    setFuture([])
    notify(`Classeur « ${name} » supprimé (${wb.sheets.length} feuille(s))`)
  }

  const openVersions = async (): Promise<void> => {
    if (!wb) return
    setVersions(await listVersions(wb.id))
    setPreRestore(await loadPreRestore(wb.id))
    setVerConfirm(null)
    setVerOpen(true)
  }

  const confirmRestore = async (): Promise<void> => {
    if (!wb || !verConfirm) return
    await savePreRestore(wb.id, wb)
    const restored: Workbook = { ...verConfirm.wb, id: wb.id, updatedAt: Date.now() }
    recalcWorkbook(restored)
    setWbs((prev) => prev.map((w) => (w.id === wb.id ? restored : w)))
    saveWorkbookDebounced(restored)
    setSel(boxOfKey(restored.activeCell ?? 'A1'))
    setVerConfirm(null)
    setVerOpen(false)
    notify(`Version du ${new Date(verConfirm.at).toLocaleString('fr-FR')} restaurée (snapshot « avant restauration » créé)`)
  }

  const onExportCsv = (): void => {
    if (!sheet) return
    downloadBlob(new Blob([csvExport(sheet)], { type: 'text/csv;charset=utf-8' }), csvFileName(sheet.name, 'csv'))
    notify(`Feuille « ${sheet.name} » exportée en CSV (BOM UTF-8, séparateur ;, décimales à virgule)`)
  }

  const onImportCsv = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f || !wb) return
    try {
      await snapshotBeforeImport()
      const text =
        typeof f.text === 'function'
          ? await f.text()
          : await new Promise<string>((res, rej) => {
              const fr = new FileReader()
              fr.onload = () => res(String(fr.result))
              fr.onerror = () => rej(fr.error)
              fr.readAsText(f)
            })
      const base = f.name.replace(/\.csv$/i, '').trim() || 'Import'
      const name = wb.sheets.some((x) => x.name === base) ? nextSheetName(wb, base) : base
      mutateWb((w) => {
        const sh = csvToSheet(name, text)
        w.sheets.push(sh)
        w.activeSheetId = sh.id
        w.activeCell = 'A1'
      })
      setSel(boxOfKey('A1'))
      notify(`CSV importé dans une nouvelle feuille « ${name} » — aucune donnée existante modifiée`)
    } catch (err) {
      notify(`Import CSV impossible : ${(err as Error).message}`)
    }
  }

  const doPrint = (): void => {
    if (!sheet) return
    const zone = printOpts.zone && sel && !(sel.c1 === sel.c2 && sel.r1 === sel.r2) ? sel : null
    setPrintZone(zone)
    const css = [
      `@page { size: A4 ${printOpts.orientation}; margin: 12mm; }`,
      '@media print {',
      '.tl-top, .tl-fmtbar, .tl-fbar, .tl-tabs, .tl-status, .kd-pop, .toast, .tl-chart, .tl-fnhint { display: none !important; }',
      '.tl-main { padding: 0 !important; }',
      '.tl-grid-zone { display: block !important; }',
      '.tl-grid-zoom { display: block !important; }',
      '.tl-grid-wrap { overflow: visible !important; border: 0 !important; flex: none !important; }',
      printOpts.repeatHeader ? '.tl-grid thead { display: table-header-group !important; }' : '.tl-grid thead { display: none !important; }',
      printOpts.fit ? '.tl-grid { font-size: 9px !important; } .tl-grid .tl-cell { min-width: 0 !important; min-height: 0 !important; }' : '',
      zone ? '.tl-print-hide { display: none !important; }' : '',
      '}'
    ].join('\n')
    let styleEl = document.getElementById('taol-print-css') as HTMLStyleElement | null
    if (!styleEl) {
      styleEl = document.createElement('style')
      styleEl.id = 'taol-print-css'
      document.head.appendChild(styleEl)
    }
    styleEl.textContent = css
    const cleanup = (): void => {
      styleEl?.remove()
      setPrintZone(null)
      window.removeEventListener('afterprint', cleanup)
    }
    window.addEventListener('afterprint', cleanup)
    setPrintOpen(false)
    if (typeof window.print === 'function') window.print()
    else notify('Impression indisponible dans cet environnement')
  }

  const onFreeze = (): void => {
    if (!sheet) return
    const p = parseKey(activeCell)
    if (!p) return
    patchSheet((sh) => {
      const v = viewOf(sh)
      v.freeze = v.freeze ? null : { c: p.col, r: p.row }
      sh.view = v
    })
  }

  const onDupSheet = (id: string): void => {
    mutateWb((w) => {
      const c = duplicateSheet(w, id)
      if (c) {
        w.activeSheetId = c.id
        w.activeCell = 'A1'
      }
    })
    setSheetMenu(null)
    notify('Feuille dupliquée')
  }

  const onDelSheet = (id: string): void => {
    if (armedDel !== id) {
      setArmedDel(id)
      return
    }
    setArmedDel(null)
    setSheetMenu(null)
    const name = wb?.sheets.find((x) => x.id === id)?.name ?? ''
    mutateWb((w) => {
      deleteSheet(w, id)
    })
    setSel(boxOfKey('A1'))
    notify(`Feuille « ${name} » supprimée`)
  }

  const commitRename = (): void => {
    if (renaming && wb) {
      mutateWb((w) => {
        renameSheet(w, renaming, renameVal)
      })
    }
    setRenaming(null)
  }

  const commitWb = (next: Workbook): void => {
    setWbs((prev) => prev.map((w) => (w.id === next.id ? next : w)))
    saveWorkbookDebounced(next)
  }

  const onRetrySave = async (): Promise<void> => {
    if (!activeId) return
    const ok = await retrySave(activeId)
    notify(ok ? 'Enregistrement réussi — classeur à jour dans IndexedDB' : 'Échec persistant — modifications conservées en mémoire')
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
    const vp = parseKey(key)
    if (vp && sheet) {
      const list = sheet.validations?.[vp.col]
      if (list && !text.startsWith('=') && text.trim() !== '' && !list.includes(text.trim())) {
        notify(`Valeur non autorisée pour la colonne ${indexToCol(vp.col)}`)
        return
      }
    }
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
    if (edit) {
      setEdit({ ...edit, text: insertRef(edit.text, key, pickRef.current, e.shiftKey) })
      pickRef.current = key
      return
    }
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
    if (mod && k === 'f') {
      e.preventDefault()
      openSearch(false)
      return
    }
    if (mod && k === 'h') {
      e.preventDefault()
      openSearch(true)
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
      pickRef.current = null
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
        if (e.shiftKey) {
          const a = activeBox ?? base
          const tc = Math.max(0, Math.min(a.c1 + dc, dims.maxC))
          const tr = Math.max(0, Math.min(a.r1 + dr, dims.maxR))
          const anchor = sel ?? a
          setSel(normBox(anchor.c1, anchor.r1, tc, tr))
          commitWb({ ...wb, activeCell: keyOf(tc, tr) })
        } else {
          const nb = moveBox(base, dc, dr, dims.maxC + 1, dims.maxR + 1)
          setSel(nb)
          const key = keyOf(nb.c1, nb.r1)
          commitWb({ ...wb, activeCell: key })
        }
      }
      return
    }
    if (e.key === 'ContextMenu' || (e.key === 'F10' && (e.shiftKey || mod))) {
      if (!activeBox) return
      e.preventDefault()
      menuViaKey.current = true
      if (e.key === 'ContextMenu' || e.shiftKey) setColMenu(activeBox.c1)
      else setRowMenu(activeBox.r1)
      return
    }
    if (!mod && !e.altKey && e.key.length === 1) {
      e.preventDefault()
      setEdit({ key: activeCell, text: e.key })
    }
  }

  const fbarText = edit ? edit.text : formulaText(sheet?.cells[activeCell])
  const onFbarChange = (v: string): void => {
    if (!edit) pickRef.current = null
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

  // Commandes réelles de la barre commune (lot 6) : recherche feuille/classeur, exports, sauvegarde JSON
  const commands: AppCommands = {
    search:
      wb && sheet
        ? [
            { id: 'feuille', label: `Dans la feuille « ${sheet.name} »`, placeholder: 'Rechercher dans la feuille…', run: (q) => runSearch(q, 'feuille', false, search?.rep ?? '') },
            { id: 'classeur', label: `Dans tout le classeur « ${wb.name} »`, placeholder: 'Rechercher dans tout le classeur…', run: (q) => runSearch(q, 'classeur', false, search?.rep ?? '') }
          ]
        : [],
    contentExports: [
      ...(wb ? [{ id: 'pdf', label: `Imprimer / exporter « ${wb.name} » en PDF`, hint: "via la boîte d’impression du navigateur", run: () => setPrintOpen(true) }] : [])
    ],
    help: [
      {
        title: 'Grille',
        items: [
          { keys: 'Flèches', label: 'déplacer la cellule active' },
          { keys: 'Maj+Flèches', label: 'étendre la sélection' },
          { keys: 'Maj+F10 / Ctrl+F10', label: 'menu colonne / ligne de la cellule active' },
          { keys: 'Entrée', label: 'éditer la cellule' },
          { keys: 'Échap', label: 'annuler / fermer' },
          { keys: 'Suppr', label: 'vider la sélection' },
          { keys: 'caractère', label: 'éditer directement la cellule' }
        ]
      },
      {
        title: 'Classeur',
        items: [
          { keys: 'Ctrl+F / Ctrl+H', label: 'rechercher / remplacer' },
          { keys: 'Ctrl+G ou F5', label: 'aller à une cellule' },
          { keys: 'Ctrl+;', label: 'insérer date (Maj : heure)' },
          { keys: 'Ctrl+C / X / V', label: 'copier / couper / coller' },
          { keys: 'Ctrl+D / Ctrl+R', label: 'remplir vers le bas / la droite' },
          { keys: 'Ctrl+Z / Ctrl+Maj+Z', label: 'annuler / rétablir' }
        ]
      }
    ]
  }

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [
      ...(['accueil', 'insertion', 'donnees', 'style', 'affichage'] as const).map((tab, i) => ({
        id: `tab-${tab}`,
        label: `Onglet du ruban ${['Accueil', 'Insertion', 'Données', 'Style', 'Affichage'][i]}`,
        icon: '🗂',
        run: () => { setRibbonTab(tab); setRibbonOpen(true) }
      })),
      { id: 'new-wb', label: 'Nouveau classeur', icon: '➕', keywords: 'créer workbook', run: () => void onNewWb() },
      { id: 'new-sheet', label: 'Nouvelle feuille', icon: '📄', keywords: 'créer ajouter onglet', run: () => onNewSheet() },
      { id: 'import', label: 'Importer un classeur (JSON)', icon: '📥', keywords: 'ouvrir fichier', run: () => importRef.current?.click() },
      { id: 'monthly', label: 'Totaux mensuels (graphique)', icon: '📊', run: () => setMonthlyOpen(true) }
    ]
    for (const s of commands.search ?? []) cmds.push({ id: `search-${s.id}`, label: s.label, icon: '🔍', run: () => s.run('') })
    for (const e of commands.contentExports ?? []) cmds.push({ id: `exp-${e.id}`, label: e.label, icon: '⬇', hint: e.hint, run: e.run })
    return cmds
  })()

  return (
    <AppShell
      appId="taol"
      appName="Taol"
      logo={app.logo!}
      mainClass="blocs-main tl-main"
      commands={commands}
      sidebarStart={{
        home: { onClick: () => setWbsOpen(true) },
        create: <button type="button" className="app-sidebar-link" aria-label="Nouveau classeur" onClick={() => void onNewWb()}>Nouveau classeur</button>,
        import: <button type="button" className="app-sidebar-link" onClick={() => importRef.current?.click()}>Importer un classeur</button>
      }}
      sidebar={
        <div className="tl-side">
          <p className="tl-side-title">Classeurs</p>
          {wbs.map((w) => (
            <button
              key={w.id}
              type="button"
              className={`tl-side-item${w.id === wb?.id ? ' active' : ''}`}
              aria-label={`Classeur ${w.name}`}
              aria-current={w.id === wb?.id ? true : undefined}
              onClick={() => onSelectWb(w.id)}
            >
              <span className="tl-side-name">{w.name}</span>
              <span className="tl-side-meta">{w.sheets.length} feuille(s)</span>
            </button>
          ))}
          <hr />
          <p className="tl-side-title">Feuilles — {wb?.name ?? ''}</p>
          {wb?.sheets.map((sh) => (
            <button
              key={sh.id}
              type="button"
              className={`tl-side-item${sh.id === sheet?.id ? ' active' : ''}`}
              aria-label={`Feuille ${sh.name}`}
              onClick={() => onPickSheet(sh.id)}
            >
              <span className="tl-side-name">{sh.name}</span>
              <span className="tl-side-meta">{Object.keys(sh.cells).length} cellule(s)</span>
            </button>
          ))}
        </div>
      }
    >
      <div className="tl-top">
        <select aria-label="Classeur actif" value={wb?.id ?? ''} onChange={(e) => onSelectWb(e.target.value)}>
          {wbs.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <button type="button" className="db-btn" aria-label="Mes classeurs" onClick={() => setWbsOpen((o) => !o)}>
          ☰ Classeurs
        </button>
        <button type="button" className="db-btn" aria-label="Renommer le classeur actif" onClick={() => { setWbRenameVal(wb?.name ?? ''); setWbRenameOpen(true) }}>
          Renommer
        </button>
        <button type="button" className="db-btn" aria-label="Dupliquer le classeur actif" onClick={() => void onDupWb()}>
          Dupliquer
        </button>
        <button
          type="button"
          className="db-btn"
          aria-label={armedWbDel ? 'Confirmer la suppression du classeur actif' : 'Supprimer le classeur actif'}
          onClick={() => void onDelWb()}
        >
          {armedWbDel ? '⚠ Confirmer la suppression' : 'Supprimer'}
        </button>
        <button type="button" className="db-btn" aria-label="Exporter le classeur actif (JSON)" disabled={!wb} onClick={() => wb && exportWb(wb)}>
          Exporter…
        </button>
        <button type="button" className="db-btn" aria-label="Importer un classeur (JSON)" onClick={() => importRef.current?.click()}>
          Importer…
        </button>
        <input ref={importRef} type="file" accept="application/json,.json" style={{ display: 'none' }} aria-label="Fichier classeur à importer" onChange={(e) => void onImportFile(e)} />
      </div>
      <div className="tl-ribbon">
        <div className="tl-ribbon-tabs" role="tablist" aria-label="Ruban Taol">
          {(
            [
              ['accueil', 'Accueil'],
              ['insertion', 'Insertion'],
              ['donnees', 'Données'],
              ['style', 'Style'],
              ['affichage', 'Affichage']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={ribbonTab === id}
              aria-label={`Onglet ${label}`}
              className={`tl-ribbon-tab${ribbonTab === id ? ' active' : ''}`}
              onClick={() => { setRibbonTab(id); setRibbonOpen(true) }}
            >
              {label}
            </button>
          ))}
          <button type="button" className="tl-ribbon-toggle" aria-expanded={ribbonOpen}
            aria-label={ribbonOpen ? 'Replier le ruban' : 'Déplier le ruban'}
            onClick={() => setRibbonOpen(!ribbonOpen)}>{ribbonOpen ? '▴' : '▾'}</button>
        </div>
        <div className="tl-ribbon-body" hidden={!ribbonOpen}>
          {ribbonTab === 'accueil' && (
            <>
              <div className="tl-ribbon-row">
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
              <FormatBar style={curStyle} onFmt={applyFmt} onComment={openComment} />
            </>
          )}
          {ribbonTab === 'insertion' && (
            <div className="tl-ribbon-row">
              <button type="button" className="db-btn" aria-label="Graphique sur la sélection" disabled={!canChart} onClick={openChart}>
                📈 Graphique
              </button>
              <button type="button" className={`db-btn${monthlyOpen ? ' active' : ''}`} aria-label="Totaux mensuels (graphique)" aria-pressed={monthlyOpen} onClick={() => setMonthlyOpen((v) => !v)}>
                📊 Mensuel
              </button>
            </div>
          )}
          {ribbonTab === 'donnees' && (
            <div className="tl-ribbon-row">
              <button type="button" className="db-btn" aria-label="Rechercher dans la feuille ou le classeur" onClick={() => openSearch(false)}>
                🔍 Rechercher (Ctrl+F)
              </button>
              <button type="button" className="db-btn" aria-label="Rechercher et remplacer" onClick={() => openSearch(true)}>
                ✏️ Remplacer (Ctrl+H)
              </button>
              <button type="button" className="db-btn" aria-label="Exporter la feuille active en CSV" disabled={!sheet} onClick={onExportCsv}>
                CSV ↓ Exporter
              </button>
              <button type="button" className="db-btn" aria-label="Importer un CSV (nouvelle feuille)" onClick={() => csvRef.current?.click()}>
                CSV ↑ Importer…
              </button>
              <input ref={csvRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} aria-label="Fichier CSV à importer" onChange={(e) => void onImportCsv(e)} />
            </div>
          )}
          {ribbonTab === 'style' && (
            <div className="tl-ribbon-row">
              <select
                className="tl-select"
                aria-label="Style de bordure"
                value={`${borderCfg.w}|${borderCfg.style ?? 'solid'}`}
                onChange={(e) => {
                  const [w, st] = e.target.value.split('|')
                  setBorderCfg((b) => ({ ...b, w: Number(w), style: st as BorderSpec['style'] }))
                }}
              >
                <option value="1|solid">Bordure fine</option>
                <option value="2|solid">Bordure moyenne</option>
                <option value="3|solid">Bordure épaisse</option>
                <option value="1|dashed">Pointillée</option>
                <option value="1|dotted">Pointillée fine</option>
              </select>
              <ColorSwatches value={borderCfg.color ?? '#000000'} onChange={(c) => setBorderCfg((b) => ({ ...b, color: c }))} title="Couleur de bordure" />
              <select
                className="tl-select"
                aria-label="Appliquer des bordures"
                value=""
                onChange={(e) => {
                  const m = e.target.value
                  if (m) onBorders(m as 'all' | 'outer' | 'none')
                }}
              >
                <option value="">Bordures…</option>
                <option value="all">Toutes les bordures</option>
                <option value="outer">Contour extérieur</option>
                <option value="none">Effacer les bordures</option>
              </select>
              <span className="tl-sep" />
              <button type="button" className="tl-tgl" aria-label="Fusionner la sélection" disabled={!canMerge} onClick={doMerge}>
                Fusionner
              </button>
              <button type="button" className="tl-tgl" aria-label="Défusionner la cellule active" disabled={!mergedHere} onClick={doUnmerge}>
                Défusionner
              </button>
              <button
                type="button"
                className={`tl-tgl${curStyle?.spark ? ' on' : ''}`}
                aria-label="Sparkline (barre proportionnelle dans la cellule)"
                aria-pressed={!!curStyle?.spark}
                onClick={() => applyFmt({ spark: !curStyle?.spark })}
              >
                📊 Sparkline
              </button>
              <button type="button" className="tl-tgl" aria-label="Mise en forme conditionnelle" onClick={openCf}>
                Conditionnelle
              </button>
              <button type="button" className="tl-tgl" aria-label="Styles rapides" onClick={() => setQuickOpen(true)}>
                Styles
              </button>
              <button type="button" className="tl-tgl" aria-label="Effacer la mise en forme" onClick={() => applyQuick(CLEAR_PATCH)}>
                Effacer la mise en forme
              </button>
            </div>
          )}
          {ribbonTab === 'affichage' && (
            <div className="tl-ribbon-row">
              <button
                type="button"
                className="db-btn"
                aria-label={view.freeze ? 'Libérer les volets' : 'Figer les volets à la cellule active'}
                onClick={onFreeze}
              >
                {view.freeze ? '🔓 Volets libérés' : '📌 Figer les volets ici'}
              </button>
              <button type="button" className="db-btn" aria-label="Affichage de la grille" onClick={() => setGridFontOpen((o) => !o)}>
                Police de la grille
              </button>
              <button type="button" className="db-btn" aria-label="Historique des versions du classeur" onClick={() => void openVersions()}>
                🕘 Historique
              </button>
              <button type="button" className="db-btn" aria-label="Imprimer ou exporter en PDF" onClick={() => setPrintOpen((o) => !o)}>
                🖨 Imprimer…
              </button>
            </div>
          )}
        </div>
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
        <div className="tl-grid-zone" ref={gridZone}>
        <div className="tl-grid-zoom" style={{ zoom, fontFamily: gridFont.family || undefined, fontSize: gridFont.size } as React.CSSProperties}>
        <Grid
          sheet={sheet}
          view={view}
          displayRows={displayRows}
          activeCell={activeCell}
          sel={sel}
          multi={multi}
          edit={edit}
          maxC={dims.maxC}
          zoom={zoom}
          onColResize={(column, width) => patchSheet((sh) => setColWidth(sh, column, width))}
          onColAutoFit={(column) => patchSheet((sh) => autoWidthCol(sh, column))}
          onReachBottom={() => setAdditionalRows({ sheetId: sheet.id, lastRow: dims.maxR + 20 })}
          onCellClick={onCellClick}
          onColClick={onColClick}
          onRowClick={onRowClick}
          onColMenu={(c) => setColMenu(c)}
          onRowMenu={(r) => setRowMenu(r)}
          onEditChange={(v) => setEdit((ed) => (ed ? { ...ed, text: v } : { key: activeCell, text: v }))}
          onCellDbl={(key) => { pickRef.current = null; setEdit({ key, text: formulaText(sheet.cells[key]) }) }}
          onEditCommit={() => edit && commitCell(edit.key, edit.text)}
          onEditCancel={() => setEdit(null)}
          onKeyDown={onKeyDown}
          valList={valList}
          printHide={printZone ? (c, r) => !(c >= printZone.c1 && c <= printZone.c2 && r >= printZone.r1 && r <= printZone.r2) : undefined}
        />
        </div>
        {sheet.charts?.map((ch) => {
          const off = gridOffsets(sheet)
          const drag = chartDrag.current?.id === ch.id ? chartDrag.current : null
          return (
            <div key={ch.id} className="tl-chart" style={{ left: off.colLeft(ch.anchor.col) + (drag?.dx ?? 0), top: off.rowTop(ch.anchor.row) + (drag?.dy ?? 0), width: ch.w }}>
              <div className="tl-chart-head" onMouseDown={(e) => startChartDrag(e, ch.id)}>
                <span className="tl-chart-head-title">{ch.title}</span>
                <select
                  aria-label={`Type du graphique ${ch.title}`}
                  value={ch.type}
                  onMouseDown={(e) => e.stopPropagation()}
                  onChange={(e) => updateChart(ch.id, { type: e.target.value as ChartType })}
                >
                  <option value="line">Courbe</option>
                  <option value="bar">Barres</option>
                  <option value="pie">Camembert</option>
                </select>
                <button type="button" className="tl-mini" aria-label={`Supprimer le graphique ${ch.title}`} onMouseDown={(e) => e.stopPropagation()} onClick={() => deleteChart(ch.id)}>
                  ×
                </button>
              </div>
              <ChartView
                data={chartData(sheet, ch.box, { header: ch.header, firstColLabels: ch.firstColLabels, seriesInRows: ch.seriesInRows })}
                type={ch.type}
                title=""
                w={ch.w}
                h={Math.max(120, ch.h - 30)}
              />
            </div>
          )
        })}
        </div>
      ) : (
        <p className="tl-muted">Aucun classeur.</p>
      )}
      {monthlyOpen && sheet && <MonthlyPanel sheet={sheet} onClose={() => setMonthlyOpen(false)} />}
      {quickOpen && (
        <div className="kd-pop tl-pop tl-menu" data-pop="taolquick" role="menu" aria-label="Styles rapides">
          <p className="tl-menu-label">Styles rapides (un clic) :</p>
          {QUICK_STYLES.map((q) => (
            <button key={q.id} type="button" role="menuitem" aria-label={`Style rapide : ${q.label}`} onClick={() => applyQuick(q.patch)}>
              {q.label}
            </button>
          ))}
          <hr />
          <button type="button" role="menuitem" aria-label="Effacer la mise en forme" onClick={() => applyQuick(CLEAR_PATCH)}>
            Effacer la mise en forme
          </button>
        </div>
      )}
      {cfTarget && sheet && (
        <div className="kd-pop tl-pop tl-menu" data-pop="taolcf" role="dialog" aria-label="Mise en forme conditionnelle">
          <p className="tl-menu-label">
            Conditionnelle — {cfTarget.box ? `plage ${keyOf(cfTarget.box.c1, cfTarget.box.r1)}:${keyOf(cfTarget.box.c2, cfTarget.box.r2)}` : `colonne ${indexToCol(cfTarget.col ?? 0)}`}
          </p>
          <div className="tl-cf-row">
            <select
              className="tl-select"
              aria-label="Opérateur de condition"
              value={cfDraft.op}
              onChange={(e) => setCfDraft((d) => ({ ...d, op: e.target.value as CfOp }))}
            >
              <option value=">">supérieur à</option>
              <option value="<">inférieur à</option>
              <option value="=">égal à</option>
              <option value="<>">différent de</option>
              <option value="between">entre</option>
              <option value="contains">contient le texte</option>
            </select>
            <input
              className="tl-size tl-cf-val"
              aria-label="Valeur de la condition"
              value={cfDraft.value}
              onChange={(e) => setCfDraft((d) => ({ ...d, value: e.target.value }))}
              placeholder="valeur"
            />
            {cfDraft.op === 'between' && (
              <input
                className="tl-size tl-cf-val"
                aria-label="Valeur max de la condition"
                value={cfDraft.value2}
                onChange={(e) => setCfDraft((d) => ({ ...d, value2: e.target.value }))}
                placeholder="max"
              />
            )}
            <select
              className="tl-select"
              aria-label="Type de règle"
              value={cfDraft.kind}
              onChange={(e) => setCfDraft((d) => ({ ...d, kind: e.target.value as 'bg' | 'databar' }))}
            >
              <option value="bg">Fond coloré</option>
              <option value="databar">Barre de données</option>
            </select>
          </div>
          <div className="tl-cf-row">
            <span className="tl-color-label">{cfDraft.kind === 'databar' ? 'Barre :' : 'Fond :'}</span>
            <ColorSwatches value={cfDraft.bg} onChange={(c) => setCfDraft((d) => ({ ...d, bg: c }))} title="Couleur de la règle" />
          </div>
          <button type="button" className="db-btn primary" aria-label="Ajouter la règle" onClick={saveCf}>
            Ajouter la règle
          </button>
          {(() => {
            const rules = (sheet.cf ?? []).filter((r) =>
              cfTarget.box
                ? !!r.box && r.box.c1 === cfTarget.box!.c1 && r.box.r1 === cfTarget.box!.r1 && r.box.c2 === cfTarget.box!.c2 && r.box.r2 === cfTarget.box!.r2
                : r.col === cfTarget.col && !r.box
            )
            if (!rules.length) return null
            return (
              <>
                <hr />
                <p className="tl-menu-label">Règles actives :</p>
                {rules.map((r, i) => (
                  <div key={i} className="tl-cf-rule">
                    <span className="tl-cf-chip" style={{ background: r.bg }} aria-hidden="true" />
                    <span className="tl-cf-desc">
                      {r.op} {String(r.value)}
                      {r.op === 'between' && r.value2 !== undefined ? ` … ${r.value2}` : ''}
                      {r.kind === 'databar' ? ' (barre)' : ''}
                    </span>
                    <button type="button" className="tl-mini" aria-label={`Supprimer la règle ${i + 1}`} onClick={() => delCfRule(r)}>
                      ×
                    </button>
                  </div>
                ))}
              </>
            )
          })()}
        </div>
      )}
      {gridFontOpen && (
        <div className="kd-pop tl-pop tl-menu" data-pop="taolgridfont" role="dialog" aria-label="Police de la grille">
          <p className="tl-menu-label">Police de la grille :</p>
          <select
            className="tl-select"
            aria-label="Police de la grille"
            value={gridFont.family}
            onChange={(e) => commitGridFont(e.target.value, gridFont.size)}
          >
            <option value="">Police par défaut</option>
            {GRID_FONTS.map((f) => (
              <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                {f.label}
              </option>
            ))}
          </select>
          <label className="tl-filterrow">
            Taille (px){' '}
            <input
              type="number"
              className="tl-size"
              aria-label="Taille de police de la grille"
              min={8}
              max={24}
              value={gridFont.size}
              onChange={(e) => commitGridFont(gridFont.family, Number(e.target.value))}
            />
          </label>
        </div>
      )}
      {valList && valList.length > 0 && (
        <datalist id="taol-datalist">
          {valList.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      )}
      {wbsOpen && (
        <div className="kd-pop tl-pop tl-menu" data-pop="taolwbs" role="dialog" aria-label="Mes classeurs">
          <p className="tl-menu-label">Mes classeurs ({wbs.length}) :</p>
          {wbs.map((w) => (
            <div key={w.id} className="tl-cf-rule">
              <span className="tl-cf-desc">
                <b>{w.name}</b>
                {w.id === wb?.id ? ' (actif)' : ''} — {(wbSizeBytes(w) / 1024).toFixed(1)} Ko, {w.sheets.length} feuille(s)
              </span>
              <button type="button" className="tl-mini" aria-label={`Ouvrir le classeur ${w.name}`} onClick={() => { onSelectWb(w.id); setWbsOpen(false) }}>
                Ouvrir
              </button>
              <button type="button" className="tl-mini" aria-label={`Exporter le classeur ${w.name}`} onClick={() => exportWb(w)}>
                Exporter
              </button>
            </div>
          ))}
        </div>
      )}
      {wbRenameOpen && (
        <div className="kd-pop tl-pop" data-pop="taolwbrename" role="dialog" aria-label="Renommer le classeur">
          <input aria-label="Nom du classeur" value={wbRenameVal} autoFocus onChange={(e) => setWbRenameVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onRenameWb() }} />
          <button type="button" className="db-btn primary" aria-label="Valider le nouveau nom du classeur" onClick={onRenameWb}>
            Renommer
          </button>
        </div>
      )}
      {verOpen && wb && (
        <div className="kd-pop tl-pop tl-menu" data-pop="taolver" role="dialog" aria-label="Historique des versions">
          <p className="tl-menu-label">Historique — « {wb.name} » ({versions.length}/50) :</p>
          {preRestore && (
            <div className="tl-cf-rule">
              <span className="tl-cf-desc">
                <b>avant restauration</b> — {new Date(preRestore.at).toLocaleString('fr-FR')} (hors quota)
              </span>
              <button type="button" className="tl-mini" aria-label={`Restaurer le snapshot avant restauration du ${new Date(preRestore.at).toLocaleString('fr-FR')}`} onClick={() => setVerConfirm(preRestore)}>
                Restaurer
              </button>
            </div>
          )}
          {versions.map((v, i) => (
            <div key={i} className="tl-cf-rule">
              <span className="tl-cf-desc">
                {new Date(v.at).toLocaleString('fr-FR')} — {v.label}
              </span>
              <button type="button" className="tl-mini" aria-label={`Restaurer la version du ${new Date(v.at).toLocaleString('fr-FR')}`} onClick={() => setVerConfirm(v)}>
                Restaurer
              </button>
            </div>
          ))}
          {versions.length === 0 && !preRestore && <p className="tl-muted">Aucune version enregistrée pour l'instant.</p>}
          {verConfirm && (
            <>
              <hr />
              <p className="tl-menu-label">Restaurer la version du {new Date(verConfirm.at).toLocaleString('fr-FR')} ? Cellules modifiées :</p>
              <div className="tl-ver-diff">
                {diffWorkbooks(wb, verConfirm.wb).slice(0, 30).map((d, i) => (
                  <div key={i} className="tl-cf-rule">
                    <span className="tl-cf-desc">
                      {d.sheet}!{d.key} : {d.before} → {d.after}
                    </span>
                  </div>
                ))}
                {diffWorkbooks(wb, verConfirm.wb).length === 0 && <p className="tl-muted">Aucune différence.</p>}
                {diffWorkbooks(wb, verConfirm.wb).length > 30 && <p className="tl-muted">… {diffWorkbooks(wb, verConfirm.wb).length - 30} autres différences.</p>}
              </div>
              <div className="tl-search-row">
                <button type="button" className="db-btn" aria-label="Annuler la restauration" onClick={() => setVerConfirm(null)}>
                  Annuler
                </button>
                <button type="button" className="db-btn primary" aria-label="Confirmer la restauration de la version" onClick={() => void confirmRestore()}>
                  Confirmer la restauration
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {printOpen && (
        <div className="kd-pop tl-pop" data-pop="taolprint" role="dialog" aria-label="Options d'impression">
          <p className="tl-menu-label">Impression / PDF de « {sheet?.name ?? ''} » :</p>
          <select className="tl-select" aria-label="Orientation d'impression" value={printOpts.orientation} onChange={(e) => setPrintOpts((o) => ({ ...o, orientation: e.target.value as 'portrait' | 'landscape' }))}>
            <option value="portrait">Portrait</option>
            <option value="landscape">Paysage</option>
          </select>
          <label className="tl-filterrow">
            <input type="checkbox" aria-label="Ajuster à la largeur de la page" checked={printOpts.fit} onChange={(e) => setPrintOpts((o) => ({ ...o, fit: e.target.checked }))} />
            Ajuster à la largeur
          </label>
          <label className="tl-filterrow">
            <input type="checkbox" aria-label="Répéter la ligne d'en-tête sur chaque page" checked={printOpts.repeatHeader} onChange={(e) => setPrintOpts((o) => ({ ...o, repeatHeader: e.target.checked }))} />
            Répéter l'en-tête
          </label>
          <label className="tl-filterrow">
            <input type="checkbox" aria-label="Imprimer uniquement la sélection" checked={printOpts.zone} disabled={!sel || (sel.c1 === sel.c2 && sel.r1 === sel.r2)} onChange={(e) => setPrintOpts((o) => ({ ...o, zone: e.target.checked }))} />
            Uniquement la sélection
          </label>
          <button type="button" className="db-btn primary" aria-label="Lancer l'impression" onClick={doPrint}>
            Lancer l'impression
          </button>
        </div>
      )}
      {search && (
        <div className="kd-pop tl-pop tl-search" data-pop="taolsearch" role="dialog" aria-label="Rechercher et remplacer">
          <div className="tl-search-row">
            <input
              aria-label="Rechercher"
              placeholder="Rechercher…"
              value={search.q}
              autoFocus
              onChange={(e) => runSearch(e.target.value, search.scope, search.showRep, search.rep)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  jumpTo(search.idx)
                }
              }}
            />
            <select
              aria-label="Portée de la recherche"
              value={search.scope}
              onChange={(e) => runSearch(search.q, e.target.value as 'feuille' | 'classeur', search.showRep, search.rep)}
            >
              <option value="feuille">Feuille active</option>
              <option value="classeur">Tout le classeur</option>
            </select>
            <span className="tl-muted" aria-live="polite">
              {search.matches.length ? `${(search.idx % search.matches.length) + 1}/${search.matches.length}` : '0'}
            </span>
            <button type="button" className="db-btn" aria-label="Résultat suivant" disabled={!search.matches.length} onClick={() => jumpTo(search.idx)}>
              ↓
            </button>
            <button type="button" className="db-btn" aria-label="Fermer la recherche" onClick={() => setSearch(null)}>
              ×
            </button>
          </div>
          {search.showRep && (
            <div className="tl-search-row">
              <input
                aria-label="Remplacer par"
                placeholder="Remplacer par…"
                value={search.rep}
                onChange={(e) => setSearch((srch) => (srch ? { ...srch, rep: e.target.value } : srch))}
              />
              <button type="button" className="db-btn" aria-label="Remplacer l'occurrence courante" disabled={!search.q || !search.matches.length} onClick={replaceCurrent}>
                Remplacer
              </button>
              <button type="button" className="db-btn" aria-label="Tout remplacer dans la portée" disabled={!search.q} onClick={replaceAllScope}>
                Tout remplacer
              </button>
            </div>
          )}
        </div>
      )}
      {chartOpen && sheet && sel && canChart && (
        <div className="kd-pop tl-pop tl-chart-modal" data-pop="taolchart" role="dialog" aria-label="Nouveau graphique">
          <div className="tl-search-row">
            <select aria-label="Type de graphique" value={chartDraft.type} onChange={(e) => setChartDraft((d) => ({ ...d, type: e.target.value as ChartType }))}>
              <option value="line">Courbe</option>
              <option value="bar">Barres</option>
              <option value="pie">Camembert</option>
            </select>
            <input aria-label="Titre du graphique" placeholder="Titre" value={chartDraft.title} onChange={(e) => setChartDraft((d) => ({ ...d, title: e.target.value }))} />
          </div>
          <div className="tl-search-row">
            <label className="tl-filterrow">
              <input type="checkbox" aria-label="Première ligne comme en-tête" checked={chartDraft.header} onChange={(e) => setChartDraft((d) => ({ ...d, header: e.target.checked }))} />
              En-tête
            </label>
            <label className="tl-filterrow">
              <input type="checkbox" aria-label="Première colonne comme libellés" checked={chartDraft.firstColLabels} onChange={(e) => setChartDraft((d) => ({ ...d, firstColLabels: e.target.checked }))} />
              Libellés (1ʳᵉ colonne)
            </label>
            <label className="tl-filterrow">
              <input type="checkbox" aria-label="Séries en lignes" checked={chartDraft.seriesInRows} onChange={(e) => setChartDraft((d) => ({ ...d, seriesInRows: e.target.checked }))} />
              Séries en lignes
            </label>
          </div>
          <ChartView data={chartData(sheet, sel, { header: chartDraft.header, firstColLabels: chartDraft.firstColLabels, seriesInRows: chartDraft.seriesInRows })} type={chartDraft.type} title={chartDraft.title} w={420} h={240} />
          <div className="tl-search-row">
            <button type="button" className="db-btn" aria-label="Annuler le graphique" onClick={() => setChartOpen(false)}>
              Annuler
            </button>
            <button type="button" className="db-btn primary" aria-label="Ajouter le graphique" onClick={addChart}>
              Ajouter
            </button>
          </div>
        </div>
      )}
      {valFor !== null && (
        <div className="kd-pop tl-pop" data-pop="taolval" role="dialog" aria-label={`Validation colonne ${indexToCol(valFor)}`}>
          <p className="tl-menu-label">Validation — colonne {indexToCol(valFor)} (une valeur par ligne) :</p>
          <textarea aria-label={`Validation colonne ${indexToCol(valFor)}`} value={valText} onChange={(e) => setValText(e.target.value)} rows={5} />
          <button type="button" className="db-btn primary" aria-label="Enregistrer la validation" onClick={saveValidation}>
            Enregistrer
          </button>
        </div>
      )}
      {commentOpen && (
        <div className="kd-pop tl-pop" data-pop="taolcomment" role="dialog" aria-label="Commentaire de la cellule">
          <textarea aria-label="Commentaire de la cellule" value={commentText} onChange={(e) => setCommentText(e.target.value)} rows={4} />
          <button type="button" className="db-btn primary" aria-label="Enregistrer le commentaire" onClick={commitComment}>
            Enregistrer
          </button>
        </div>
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
      {colMenu !== null && sheet && (
        <div className="kd-pop tl-pop tl-menu" data-pop="taolcolmenu" role="menu" tabIndex={-1} ref={colMenuRef} aria-label={`Menu colonne ${indexToCol(colMenu)}`}>
          <button type="button" role="menuitem" aria-label={`Trier ${L} croissant`} onClick={() => { patchSheet((sh) => { sh.view = cycleSort(viewOf(sh), colMenu) }); setColMenu(null) }}>
            Trier croissant (A→Z)
          </button>
          <button type="button" role="menuitem" aria-label={`Trier ${L} décroissant`} onClick={() => { patchSheet((sh) => { sh.view = cycleSort(viewOf(sh), colMenu) }); setColMenu(null) }}>
            Trier décroissant (Z→A)
          </button>
          <button type="button" role="menuitem" aria-label="Effacer les tris" onClick={() => { patchSheet((sh) => { sh.view = setSortCriteria(viewOf(sh), []) }); setColMenu(null) }}>
            Effacer les tris
          </button>
          <p className="tl-menu-label">Filtrer (valeurs visibles) :</p>
          <button type="button" role="menuitem" aria-label={`Tout cocher la colonne ${L}`} onClick={() => patchSheet((sh) => { sh.view = setFilterAll(viewOf(sh), colMenu, true) })}>
            Tout cocher
          </button>
          {columnValues(sheet, colMenu).map((v) => (
            <label key={v} className="tl-filterrow">
              <input
                type="checkbox"
                aria-label={`Filtrer ${L} : ${v === '' ? '(vide)' : v}`}
                checked={view.filters[colMenu] === undefined || view.filters[colMenu] === null || (view.filters[colMenu]?.includes(v) ?? false)}
                onChange={() => patchSheet((sh) => { sh.view = toggleFilterValue(viewOf(sh), sh, colMenu, v) })}
              />
              {v === '' ? '(vide)' : v}
            </label>
          ))}
          <hr />
          <button type="button" role="menuitem" aria-label={`Insérer une colonne avant ${L}`} onClick={() => { mutateWb((w) => insertColsWb(w, sheet.id, colMenu, 1)); setColMenu(null) }}>
            Insérer une colonne avant
          </button>
          <button type="button" role="menuitem" aria-label={`Insérer une colonne après ${L}`} onClick={() => { mutateWb((w) => insertColsWb(w, sheet.id, colMenu + 1, 1)); setColMenu(null) }}>
            Insérer une colonne après
          </button>
          <button type="button" role="menuitem" aria-label={`Supprimer la colonne ${L}`} onClick={() => { mutateWb((w) => deleteColsWb(w, sheet.id, colMenu, colMenu)); setColMenu(null) }}>
            Supprimer la colonne
          </button>
          <button type="button" role="menuitem" aria-label={`Masquer la colonne ${L}`} onClick={() => { patchSheet((sh) => toggleHidden(sh, 'col', colMenu)); setColMenu(null) }}>
            Masquer la colonne
          </button>
          <label className="tl-filterrow">
            Largeur (px){' '}
            <input
              aria-label={`Largeur colonne ${L}`}
              defaultValue={sheet.widths?.[colMenu] ?? ''}
              onChange={(e) => patchSheet((sh) => setColWidth(sh, colMenu, e.target.value.trim() === '' ? null : Number(e.target.value)))}
            />
          </label>
          <button type="button" role="menuitem" aria-label={`Ajuster la largeur de ${L} au contenu`} onClick={() => { patchSheet((sh) => autoWidthCol(sh, colMenu)); setColMenu(null) }}>
            Ajuster au contenu
          </button>
          <button
            type="button"
            role="menuitem"
            aria-label={`Conditionnelle colonne ${L}`}
            onClick={() => {
              setCfTarget({ col: colMenu })
              setCfDraft({ op: '>', value: '', value2: '', bg: '#fee2e2', kind: 'bg' })
              setColMenu(null)
            }}
          >
            Mise en forme conditionnelle (colonne)
          </button>
          <button
            type="button"
            role="menuitem"
            aria-label={`Validation (liste) ${L}`}
            onClick={() => {
              const c = colMenu
              setValFor(c)
              setValText((sheet?.validations?.[c] ?? columnValues(sheet!, c).filter((v) => v !== '')).join('\n'))
              setColMenu(null)
            }}
          >
            Validation (liste)…
          </button>
          {Object.keys(sheet.hiddenCols ?? {}).length > 0 && (
            <button type="button" role="menuitem" aria-label="Afficher toutes les colonnes" onClick={() => { patchSheet((sh) => unhideAll(sh, 'col')); setColMenu(null) }}>
              Afficher toutes les colonnes ({Object.keys(sheet.hiddenCols ?? {}).length} masquée(s))
            </button>
          )}
        </div>
      )}
      {rowMenu !== null && sheet && (
        <div className="kd-pop tl-pop tl-menu" data-pop="taolrowmenu" role="menu" tabIndex={-1} ref={rowMenuRef} aria-label={`Menu ligne ${rowMenu + 1}`}>
          <button type="button" role="menuitem" aria-label={`Insérer une ligne avant ${rowMenu + 1}`} onClick={() => { mutateWb((w) => insertRowsWb(w, sheet.id, rowMenu, 1)); setRowMenu(null) }}>
            Insérer une ligne avant
          </button>
          <button type="button" role="menuitem" aria-label={`Insérer une ligne après ${rowMenu + 1}`} onClick={() => { mutateWb((w) => insertRowsWb(w, sheet.id, rowMenu + 1, 1)); setRowMenu(null) }}>
            Insérer une ligne après
          </button>
          <button type="button" role="menuitem" aria-label={`Supprimer la ligne ${rowMenu + 1}`} onClick={() => { mutateWb((w) => deleteRowsWb(w, sheet.id, rowMenu, rowMenu)); setRowMenu(null) }}>
            Supprimer la ligne
          </button>
          <button type="button" role="menuitem" aria-label={`Masquer la ligne ${rowMenu + 1}`} onClick={() => { patchSheet((sh) => toggleHidden(sh, 'row', rowMenu)); setRowMenu(null) }}>
            Masquer la ligne
          </button>
          <label className="tl-filterrow">
            Hauteur (px){' '}
            <input
              aria-label={`Hauteur ligne ${rowMenu + 1}`}
              defaultValue={sheet.rowHeights?.[rowMenu] ?? ''}
              onChange={(e) =>
                patchSheet((sh) => {
                  sh.rowHeights = { ...(sh.rowHeights ?? {}) }
                  const v = Number(e.target.value)
                  if (!v || v <= 0) delete sh.rowHeights[rowMenu]
                  else sh.rowHeights[rowMenu] = Math.max(14, Math.min(200, Math.round(v)))
                })
              }
            />
          </label>
          {Object.keys(sheet.hiddenRows ?? {}).length > 0 && (
            <button type="button" role="menuitem" aria-label="Afficher toutes les lignes" onClick={() => { patchSheet((sh) => unhideAll(sh, 'row')); setRowMenu(null) }}>
              Afficher toutes les lignes ({Object.keys(sheet.hiddenRows ?? {}).length} masquée(s))
            </button>
          )}
        </div>
      )}
      {sheetMenu && wb && (
        <div className="kd-pop tl-pop tl-menu" data-pop="taolsheetmenu" role="menu" aria-label={`Menu feuille ${wb.sheets.find((x) => x.id === sheetMenu)?.name ?? ''}`}>
          <button type="button" role="menuitem" aria-label={`Dupliquer la feuille ${wb.sheets.find((x) => x.id === sheetMenu)?.name ?? ''}`} onClick={() => onDupSheet(sheetMenu)}>
            Dupliquer
          </button>
          <button
            type="button"
            role="menuitem"
            aria-label={armedDel === sheetMenu ? `Confirmer la suppression de ${wb.sheets.find((x) => x.id === sheetMenu)?.name ?? ''}` : `Supprimer la feuille ${wb.sheets.find((x) => x.id === sheetMenu)?.name ?? ''}`}
            onClick={() => onDelSheet(sheetMenu)}
          >
            {armedDel === sheetMenu ? '⚠ Confirmer la suppression' : 'Supprimer'}
          </button>
        </div>
      )}
      <div className="tl-tabs" role="tablist" aria-label="Feuilles du classeur">
        {wb?.sheets.map((s) => (
          renaming === s.id ? (
            <input
              key={s.id}
              className="tl-rename"
              aria-label="Renommer la feuille"
              value={renameVal}
              autoFocus
              onChange={(e) => setRenameVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename()
                else if (e.key === 'Escape') setRenaming(null)
              }}
              onBlur={commitRename}
            />
          ) : (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={sheet?.id === s.id}
              className={`tl-tab${sheet?.id === s.id ? ' active' : ''}`}
              aria-label={`Feuille ${s.name}`}
              onClick={() => onPickSheet(s.id)}
              onDoubleClick={() => {
                setRenaming(s.id)
                setRenameVal(s.name)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                setSheetMenu(s.id)
              }}
            >
              {s.name}
            </button>
          )
        ))}
        <button type="button" className="tl-tab" aria-label="Nouvelle feuille" onClick={onNewSheet}>
          +
        </button>
      </div>
      <StatusBar
        cellKey={activeCell}
        status={status}
        mode={statusMode}
        savedAt={activeId ? savedAtById[activeId] ?? null : null}
        saveStatus={activeId ? saveStatusById[activeId] : undefined}
        onRetrySave={() => void onRetrySave()}
        zoom={zoom}
        onCycleMode={() => setStatusMode((m) => (m === 'somme' ? 'moyenne' : m === 'moyenne' ? 'nb' : 'somme'))}
        onZoom={onZoom}
        onZoomReset={() => {
          setZoom(1)
          localStorage.setItem('skouar:taol:zoom', '1')
        }}
      />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Taol" />}
    </AppShell>
  )
}
