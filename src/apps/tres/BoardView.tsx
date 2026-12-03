import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '../../shared/notify'
import { uid } from '../../shared/db'
import type { Board, BoardItem, Drawing, FrameItem, ImageItem, NoteItem, RefCardItem, SwatchItem, Vec } from './model'
import { sampleImageColor, shadeVariant } from './colors'
import { openPhotoViewer, type ViewerItem } from '../../shared/PhotoViewer'
import { newBoard, newDrawing, BOARD_TEMPLATES } from './model'
import {
  addItem,
  alignItems,
  distributeItems,
  groupItems,
  hitItem,
  itemLabel,
  moveItems,
  moveZ,
  removeItems,
  resizeItem,
  setItemRotation,
  snap,
  topItemAt,
  ungroupItems,
  updateItem,
  type AlignKind
} from './board'
import { drawBoard, identityView, renderPng, toWorld, type ViewTransform } from './render'
import { onCmd } from '../../shared/cmdbar'
import { boardToPdfBlob, exportProjectPackage } from './export'
import { listPistesOf as lp, listMediaOf as lm } from './store'
import { getMedia, listMediaOf, loadBoard, saveBoard, saveDrawing, saveMedia, listDrawingsOf, listPistesOf, savePiste, type TresSettings } from './store'
import SketchView from './SketchView'
import { createPisteData, newPisteDrawing, pisteRefs, mediaInUse } from './pistes'
import type { Piste } from './model'

interface Props {
  projectId: string
  boardId: string
  settings: TresSettings
  onSettings: (patch: Partial<TresSettings>) => void
  readOnly?: boolean
}

interface DragState {
  mode: 'move' | 'resize' | 'rotate' | 'pan' | 'lasso' | 'marquee'
  start: Vec
  last: Vec
  orig?: Board
  moved?: boolean
  handle?: 'br' | 'rot'
  lasso?: Vec[]
}

export default function BoardView({ projectId, boardId, settings, onSettings, readOnly = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [board, setBoard] = useState<Board | null>(null)
  const [drawings, setDrawings] = useState<Map<string, Drawing>>(new Map())
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(new Map())
  const [view, setView] = useState<ViewTransform>(identityView())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [lasso, setLasso] = useState<Vec[] | null>(null)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [zoomLabel, setZoomLabel] = useState(100)
  const [editingFrame, setEditingFrame] = useState<FrameItem | null>(null)
  const [editingPiste, setEditingPiste] = useState<Piste | null>(null)
  const [pistes, setPistes] = useState<Piste[]>([])
  const [panel, setPanel] = useState<'objects' | 'props'>('objects')
  const [pickFor, setPickFor] = useState<string | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const boardRef = useRef<Board | null>(null)
  boardRef.current = board
  const viewRef = useRef(view)
  viewRef.current = view
  const selRef = useRef(selected)
  selRef.current = selected
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const persist = useCallback((b: Board) => {
    if (readOnly) return
    setSaveState('saving')
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveBoard(projectId, b)
        .then(() => setSaveState('saved'))
        .catch(() => setSaveState('error'))
    }, 400)
  }, [projectId, readOnly])

  const apply = useCallback((next: Board) => {
    setBoard(next)
    persist(next)
  }, [persist])

  useEffect(() => {
    let alive = true
    Promise.all([loadBoard(boardId), listDrawingsOf(projectId), listMediaOf(projectId), listPistesOf(projectId)])
      .then(async ([b, ds, ms, ps]) => {
        if (!alive) return
        setBoard(b ?? newBoard(boardId, 'Planche'))
        setPistes(ps)
        setDrawings(new Map(ds.map((d) => [d.id, d])))
        const imgs = new Map<string, HTMLImageElement>()
        for (const m of ms) {
          const img = new Image()
          img.src = URL.createObjectURL(m.blob)
          await img.decode().catch(() => {})
          imgs.set(m.id, img)
        }
        setImages(imgs)
      })
      .catch(() => {
        if (alive) notify('Lecture de la planche impossible — planche neuve en mémoire, rien n’est écrasé')
      })
    return () => {
      alive = false
    }
  }, [boardId, projectId])

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    const b = boardRef.current
    if (!canvas || !b) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    drawBoard(ctx, b, viewRef.current, { selection: selRef.current, drawings, images, grid: settings.grid })
  }, [drawings, images, settings.grid])

  useEffect(() => {
    redraw()
  }, [redraw, board, selected, lasso])

  const resizeCanvas = useCallback(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    canvas.width = wrap.clientWidth
    canvas.height = wrap.clientHeight
    redraw()
  }, [redraw])

  useEffect(() => {
    resizeCanvas()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(resizeCanvas)
    if (wrapRef.current) ro.observe(wrapRef.current)
    return () => ro.disconnect()
  }, [resizeCanvas])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (t && t.closest('input, textarea, select, [contenteditable="true"]')) return
      if (readOnly) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selRef.current.size && boardRef.current) {
          e.preventDefault()
          apply(removeItems(boardRef.current, [...selRef.current]))
          setSelected(new Set())
        }
      }
      const arrows: Record<string, Vec> = { ArrowLeft: { x: -4, y: 0 }, ArrowRight: { x: 4, y: 0 }, ArrowUp: { x: 0, y: -4 }, ArrowDown: { x: 0, y: 4 } }
      if (arrows[e.key] && selRef.current.size && boardRef.current) {
        e.preventDefault()
        apply(moveItems(boardRef.current, [...selRef.current], arrows[e.key]))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [apply, readOnly])

  const toLocal = (e: { clientX: number; clientY: number }): Vec => {
    const canvas = canvasRef.current!
    const r = canvas.getBoundingClientRect()
    return toWorld(viewRef.current, e.clientX - r.left, e.clientY - r.top)
  }

  const createPiste = async (): Promise<void> => {
    const b = boardRef.current
    if (!b || !selected.size) return
    const ids = [...selected]
    const d = newPisteDrawing(`Piste ${pistes.length + 1}`)
    await saveDrawing(projectId, d)
    setDrawings((m) => new Map(m).set(d.id, d))
    const p = createPisteData(d.name, d.id, b, ids, '')
    await savePiste(projectId, p)
    setPistes((ps) => [...ps, p])
    const frame: FrameItem = { id: uid(), kind: 'frame', x: 200, y: 140, w: 640, h: 440, rotation: 0, locked: false, groupId: null, drawingId: d.id, name: d.name }
    apply(addItem(b, frame))
    setEditingPiste(p)
    setEditingFrame(frame)
    notify(`Piste « ${d.name} » créée — ${ids.length} référence(s)`)
  }

  const addFiles = async (files: FileList | File[]): Promise<void> => {
    const b = boardRef.current
    if (!b) return
    let next = b
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('image/')) {
        notify(`« ${f.name} » n’est pas une image — ignoré`)
        continue
      }
      if (f.size > 20 * 1024 * 1024) {
        notify(`« ${f.name} » dépasse 20 Mo — ignoré`)
        continue
      }
      const mid = uid()
      await saveMedia(projectId, { id: mid, name: f.name, mime: f.type, size: f.size, blob: f })
      const img = new Image()
      img.src = URL.createObjectURL(f)
      await img.decode().catch(() => {})
      setImages((m) => new Map(m).set(mid, img))
      const it: BoardItem = { id: uid(), kind: 'image', x: 80 + next.items.length * 24, y: 80 + next.items.length * 24, w: Math.min(360, img.naturalWidth || 360), h: Math.min(280, img.naturalHeight || 280), rotation: 0, locked: false, groupId: null, mediaId: mid }
      next = addItem(next, it)
    }
    if (next !== b) apply(next)
  }

  const addNote = (): void => {
    const b = boardRef.current
    if (!b) return
    const it: NoteItem = { id: uid(), kind: 'note', x: 120, y: 120, w: 260, h: 110, rotation: 0, locked: false, groupId: null, text: 'Nouvelle note', fontSize: 18, color: '#1e293b', bg: '#fef9c3' }
    apply(addItem(b, it))
    setSelected(new Set([it.id]))
  }

  const addRef = (): void => {
    const b = boardRef.current
    if (!b) return
    const it: RefCardItem = { id: uid(), kind: 'ref', x: 160, y: 160, w: 280, h: 120, rotation: 0, locked: false, groupId: null, title: 'Référence', note: '', tags: [], url: '' }
    apply(addItem(b, it))
    setSelected(new Set([it.id]))
  }

  const addSwatch = (): void => {
    const b = boardRef.current
    if (!b) return
    const it: SwatchItem = { id: uid(), kind: 'swatch', x: 200, y: 200, w: 240, h: 48, rotation: 0, locked: false, groupId: null, colors: ['#0f172a', '#db2777', '#f59e0b', '#22c55e', '#e2e8f0'] }
    apply(addItem(b, it))
    setSelected(new Set([it.id]))
  }

  const addFrame = async (): Promise<void> => {
    const b = boardRef.current
    if (!b) return
    const did = uid()
    const d = newDrawing(did, `Cadre ${b.items.filter((i) => i.kind === 'frame').length + 1}`, uid())
    await saveDrawing(projectId, d)
    setDrawings((m) => new Map(m).set(did, d))
    const it: FrameItem = { id: uid(), kind: 'frame', x: 240, y: 180, w: 560, h: 380, rotation: 0, locked: false, groupId: null, drawingId: did, name: d.name }
    apply(addItem(b, it))
    setSelected(new Set([it.id]))
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    const b = boardRef.current
    if (!b) return
    canvasRef.current!.setPointerCapture(e.pointerId)
    const p = toLocal(e)
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      dragRef.current = { mode: 'pan', start: { x: e.clientX, y: e.clientY }, last: { x: e.clientX, y: e.clientY } }
      return
    }
    if (readOnly) return
    const hit = topItemAt(b, p)
    if (pickFor) {
      if (hit && hit.kind === 'image') {
        const img = images.get((hit as ImageItem).mediaId)
        if (!img) {
          notify('Image pas encore chargée — réessaie dans un instant')
          return
        }
        const nx = Math.max(0, Math.min(1, (p.x - hit.x) / hit.w))
        const ny = Math.max(0, Math.min(1, (p.y - hit.y) / hit.h))
        const { hex, alpha } = sampleImageColor(img, nx, ny)
        const sw = b.items.find((i) => i.id === pickFor) as SwatchItem | undefined
        if (sw) {
          const sources = [...(sw.colorSources ?? sw.colors.map(() => null))]
          sources.push({ mediaId: (hit as ImageItem).mediaId, x: nx, y: ny })
          apply(updateItem(b, sw.id, { colors: [...sw.colors, hex], colorSources: sources } as Partial<BoardItem>))
          notify(alpha < 255 ? `Couleur prélevée ${hex} (pixel semi-transparent, aplatie sur blanc)` : `Couleur prélevée ${hex}`)
        }
        setPickFor(null)
      } else if (hit && hit.kind === 'swatch' && hit.id === pickFor) {
        // clic sur le nuancier lui-même : annule le prélèvement
        setPickFor(null)
      }
      return
    }
    if (hit && !hit.locked) {
      let sel = selRef.current
      if (!sel.has(hit.id)) {
        sel = new Set(e.ctrlKey || e.metaKey ? [...sel, hit.id] : [hit.id])
        setSelected(sel)
      }
      const bb = { x: hit.x, y: hit.y, w: hit.w, h: hit.h }
      const inBr = p.x > bb.x + bb.w - 14 / viewRef.current.zoom && p.y > bb.y + bb.h - 14 / viewRef.current.zoom && p.x < bb.x + bb.w + 8 && p.y < bb.y + bb.h + 8
      const inRot = p.y < bb.y - 18 / viewRef.current.zoom && p.y > bb.y - 34 / viewRef.current.zoom && p.x > cx0(bb) - 10 && p.x < cx0(bb) + 10
      dragRef.current = {
        mode: inBr ? 'resize' : inRot ? 'rotate' : 'move',
        start: p,
        last: p,
        orig: b,
        moved: false,
        handle: inBr ? 'br' : inRot ? 'rot' : undefined
      }
    } else {
      setSelected(new Set())
      dragRef.current = { mode: 'lasso', start: p, last: p, lasso: [p] }
      setLasso([p])
    }
  }

  const cx0 = (bb: { x: number; w: number }): number => bb.x + bb.w / 2

  const onPointerMove = (e: React.PointerEvent): void => {
    const drag = dragRef.current
    const b = boardRef.current
    if (!drag || !b) return
    const p = toLocal(e)
    if (drag.mode === 'pan') {
      const dx = e.clientX - drag.last.x
      const dy = e.clientY - drag.last.y
      drag.last = { x: e.clientX, y: e.clientY }
      setView((v) => ({ ...v, ox: v.ox + dx, oy: v.oy + dy }))
      return
    }
    if (drag.mode === 'lasso' && drag.lasso) {
      drag.lasso.push(p)
      setLasso([...drag.lasso])
      return
    }
    if (!drag.orig) return
    const ids = [...selRef.current]
    if (drag.mode === 'move') {
      const dx = p.x - drag.start.x
      const dy = p.y - drag.start.y
      if (Math.abs(dx) + Math.abs(dy) > 1) drag.moved = true
      let dd = { x: dx, y: dy }
      if (settings.snap) dd = { x: snap(dx, 10), y: snap(dy, 10) }
      setBoard(moveItems(drag.orig, ids, dd))
    } else if (drag.mode === 'resize' && ids.length === 1) {
      const it = drag.orig.items.find((x) => x.id === ids[0])
      if (it) {
        const w = Math.max(20, p.x - it.x)
        const h = Math.max(20, p.y - it.y)
        setBoard(resizeItem(drag.orig, it.id, w, h))
        drag.moved = true
      }
    } else if (drag.mode === 'rotate' && ids.length === 1) {
      const it = drag.orig.items.find((x) => x.id === ids[0])
      if (it) {
        const c = { x: it.x + it.w / 2, y: it.y + it.h / 2 }
        const ang = Math.atan2(p.y - c.y, p.x - c.x) + Math.PI / 2
        setBoard(setItemRotation(drag.orig, ids, settings.snap ? snap(ang, Math.PI / 12) : ang))
        drag.moved = true
      }
    }
  }

  const onPointerUp = (): void => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag) return
    if (drag.mode === 'lasso' && drag.lasso && drag.lasso.length > 2 && boardRef.current) {
      const b = boardRef.current
      const sel = b.items.filter((it) => {
        const bb = { x: it.x, y: it.y, w: it.w, h: it.h }
        return drag.lasso!.some((lp) => hitItem(it, lp, 4)) || [bb, { x: bb.x + bb.w, y: bb.y }, { x: bb.x, y: bb.y + bb.h }, { x: bb.x + bb.w, y: bb.y + bb.h }, { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 }].some((c) => polyHit(drag.lasso!, c))
      })
      setSelected(new Set(sel.map((it) => it.id)))
      setLasso(null)
      return
    }
    if (drag.moved && boardRef.current) persist(boardRef.current)
  }

  const polyHit = (poly: Vec[], pt: Vec): boolean => {
    let inside = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i]
      const b = poly[j]
      if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
    }
    return inside
  }

  const onWheel = (e: React.WheelEvent): void => {
    const canvas = canvasRef.current!
    const r = canvas.getBoundingClientRect()
    const sx = e.clientX - r.left
    const sy = e.clientY - r.top
    setView((v) => {
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
      const zoom = Math.min(4, Math.max(0.05, v.zoom * factor))
      const k = zoom / v.zoom
      return { zoom, ox: sx - (sx - v.ox) * k, oy: sy - (sy - v.oy) * k }
    })
  }

  useEffect(() => {
    setZoomLabel(Math.round(view.zoom * 100))
  }, [view.zoom])

  const fitView = (): void => {
    const wrap = wrapRef.current
    const b = boardRef.current
    if (!wrap || !b) return
    const z = Math.min(wrap.clientWidth / b.w, wrap.clientHeight / b.h) * 0.92
    setView({ zoom: z, ox: (wrap.clientWidth - b.w * z) / 2, oy: (wrap.clientHeight - b.h * z) / 2 })
  }

  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    if (readOnly) return
    if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files)
  }

  useEffect(() => {
    const off = onCmd<{ type: string }>('tres', (d) => {
      const b = boardRef.current
      if (!b) return
      if (d.type === 'export-board-png') {
        const canvas = document.createElement('canvas')
        canvas.width = b.w
        canvas.height = b.h
        const ctx = canvas.getContext('2d')!
        drawBoard(ctx, b, { zoom: 1, ox: 0, oy: 0 }, { drawings, images })
        canvas.toBlob((blob) => {
          if (!blob) return
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = `${b.name.replace(/\s+/g, '-').toLowerCase() || 'planche'}.png`
          a.click()
          setTimeout(() => URL.revokeObjectURL(a.href), 4000)
          notify('PNG de la planche exporté')
        }, 'image/png')
      }
      if (d.type === 'export-pdf') {
        void boardToPdfBlob(b, [...drawings.values()], (d2) => renderPng(d2, 2)).then((blob) => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = `${b.name.replace(/\s+/g, '-').toLowerCase() || 'planche'}.pdf`
          a.click()
          setTimeout(() => URL.revokeObjectURL(a.href), 4000)
          notify('PDF exporté')
        })
      }
      if (d.type === 'export-package') {
        void (async () => {
          const [ps, ms] = await Promise.all([lp(projectId), lm(projectId)])
          const proj = { id: projectId, kind: 'board' as const, name: b.name, drawingIds: [boardId], createdAt: 0, updatedAt: Date.now() }
          const blob = await exportProjectPackage(proj, b, [...drawings.values()], ps, ms)
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = `${b.name.replace(/\s+/g, '-').toLowerCase() || 'projet'}.tres.zip`
          a.click()
          setTimeout(() => URL.revokeObjectURL(a.href), 4000)
          notify('Paquet projet exporté (.tres.zip)')
        })()
      }
    })
    return off
  }, [boardId, drawings, images, projectId])

  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      const files = e.clipboardData?.files
      if (files?.length) void addFiles(files)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  if (editingFrame) {
    return (
      <div className="tres-frame-edit">
        <div className="tres-frame-edit-head">
          <button type="button" className="tres-mini" onClick={() => setEditingFrame(null)}>
            ← Retour à la planche
          </button>
          <strong>{editingFrame.name}</strong>
        </div>
        <SketchView
          projectId={projectId}
          drawingId={editingFrame.drawingId}
          settings={settings}
          onSettings={onSettings}
          refs={editingPiste && board ? pisteRefs(board, editingPiste) : undefined}
          refNote={editingPiste?.note}
          onRefNote={(note) => {
            if (editingPiste) {
              const np = { ...editingPiste, note }
              void savePiste(projectId, np)
              setEditingPiste(np)
              setPistes((ps) => ps.map((x) => (x.id === np.id ? np : x)))
            }
          }}
          images={images}
          onClose={() => {
            setEditingFrame(null)
            setEditingPiste(null)
          }}
          onRenamed={(name) => {
            if (boardRef.current) apply(updateItem(boardRef.current, editingFrame.id, { name } as Partial<BoardItem>))
          }}
        />
      </div>
    )
  }

  if (!board) return <section className="tres-view"><p className="tres-empty">Chargement…</p></section>

  const selItems = board.items.filter((it) => selected.has(it.id))
  const selOne = selItems.length === 1 ? selItems[0] : null

  const viewBoardImage = async (target: ImageItem): Promise<void> => {
    const b = boardRef.current
    if (!b) return
    const imgs = b.items.filter((i) => i.kind === 'image') as ImageItem[]
    const items: ViewerItem[] = []
    for (const im of imgs) {
      const m = await getMedia(im.mediaId)
      if (!m) continue
      const el = images.get(im.mediaId)
      items.push({ id: im.id, blob: m.blob, w: el?.naturalWidth || im.w, h: el?.naturalHeight || im.h, caption: m.name })
    }
    if (!items.length) return
    const idx = items.findIndex((i) => i.id === target.id)
    const action = editingPiste
      ? {
          label: '⭐ Utiliser comme référence',
          ariaLabel: 'Utiliser cette image comme référence de la piste en cours',
          onClick: (item: ViewerItem) => {
            const im = b.items.find((x) => x.id === item.id) as ImageItem | undefined
            const p = editingPiste
            if (!im || !p) return
            const refItemIds = p.refItemIds.includes(im.id) ? p.refItemIds : [...p.refItemIds, im.id]
            const mediaIds = p.mediaIds.includes(im.mediaId) ? p.mediaIds : [...p.mediaIds, im.mediaId]
            void savePiste(projectId, { ...p, refItemIds, mediaIds }).then(() => {
              setPistes((ps) => ps.map((x) => (x.id === p.id ? { ...x, refItemIds, mediaIds } : x)))
              notify('Image ajoutée aux références de la piste')
            })
          }
        }
      : undefined
    void openPhotoViewer(items, idx < 0 ? 0 : idx, { action, returnFocus: document.activeElement as HTMLElement | null })
  }

  const addVariant = (sw: SwatchItem, hex: string, dir: 'lighter' | 'darker'): void => {
    const v = shadeVariant(hex, dir)
    const b = boardRef.current
    if (!b) return
    const sources = [...(sw.colorSources ?? sw.colors.map(() => null))]
    sources.push(null)
    apply(updateItem(b, sw.id, { colors: [...sw.colors, v], colorSources: sources } as Partial<BoardItem>))
  }

  return (
    <section className="tres-view">
      {readOnly && <p className="tres-readonly" role="status">Lecture seule — ce projet est en cours d'édition dans un autre onglet.</p>}
      <div className="tres-toolbar" role="toolbar" aria-label="Outils de la planche">
        <button type="button" className="tres-mini" disabled={readOnly} onClick={() => fileRef.current?.click()} title="Ajouter des images locales (ou glisser-déposer / coller)">
          🖼️ Image
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple className="tres-hidden" aria-label="Parcourir des images" onChange={(e) => { void addFiles(e.target.files ?? []); e.target.value = '' }} />
        <button type="button" className="tres-mini" disabled={readOnly} onClick={addNote}>📝 Note</button>
        <button type="button" className="tres-mini" disabled={readOnly} onClick={addRef}>🔖 Référence</button>
        <button type="button" className="tres-mini" disabled={readOnly} onClick={addSwatch}>🎨 Nuancier</button>
        <button type="button" className="tres-mini" disabled={readOnly} onClick={() => void addFrame()}>🖼️ Cadre</button>
        <span className="tres-sep" />
        {(['left', 'center', 'right', 'top', 'middle', 'bottom'] as AlignKind[]).map((a) => (
          <button key={a} type="button" className="tres-mini" disabled={readOnly || selected.size < 2} title={`Aligner ${a}`} aria-label={`Aligner ${a}`} onClick={() => boardRef.current && apply(alignItems(boardRef.current, [...selected], a))}>
            {a === 'left' ? '⇤' : a === 'center' ? '↔' : a === 'right' ? '⇥' : a === 'top' ? '⤒' : a === 'middle' ? '↕' : '⤓'}
          </button>
        ))}
        <button type="button" className="tres-mini" disabled={readOnly || selected.size < 3} title="Distribuer horizontalement" onClick={() => boardRef.current && apply(distributeItems(boardRef.current, [...selected], 'h'))}>⇆</button>
        <button type="button" className="tres-mini" disabled={readOnly || selected.size < 3} title="Distribuer verticalement" onClick={() => boardRef.current && apply(distributeItems(boardRef.current, [...selected], 'v'))}>⇅</button>
        <span className="tres-sep" />
        <button type="button" className="tres-mini" disabled={readOnly || !selected.size} title="Grouper" onClick={() => boardRef.current && apply(groupItems(boardRef.current, [...selected], uid()))}>⧉</button>
        <button type="button" className="tres-mini" disabled={readOnly || !selected.size} title="Dégrouper" onClick={() => boardRef.current && apply(ungroupItems(boardRef.current, [...selected]))}>⧉̸</button>
        <button type="button" className="tres-mini" disabled={readOnly || !selected.size} title="Premier plan" onClick={() => boardRef.current && apply(moveZ(boardRef.current, [...selected], 'top'))}>⤒</button>
        <button type="button" className="tres-mini" disabled={readOnly || !selected.size} title="Dernier plan" onClick={() => boardRef.current && apply(moveZ(boardRef.current, [...selected], 'bottom'))}>⤓</button>
        <span className="tres-sep" />
        <button
          type="button"
          className="tres-mini"
          disabled={readOnly || !selected.size}
          title="Créer une piste : cadre de dessin associé à la sélection, avec volet de références"
          onClick={() => void createPiste()}
        >
          ✨ Créer une piste
        </button>
        <span className="tres-sep" />
        <button type="button" className={`tres-mini${settings.grid ? ' active' : ''}`} aria-pressed={settings.grid} title="Grille" onClick={() => onSettings({ grid: !settings.grid })}>▦</button>
        <button type="button" className={`tres-mini${settings.snap ? ' active' : ''}`} aria-pressed={settings.snap} title="Accrochage" onClick={() => onSettings({ snap: !settings.snap })}>🧲</button>
        <span className="tres-sep" />
        <button type="button" className="tres-mini" onClick={() => setView((v) => ({ ...v, zoom: Math.max(0.05, v.zoom / 1.25) }))} aria-label="Dézoomer">−</button>
        <span className="tres-zoom" aria-live="polite">{zoomLabel}%</span>
        <button type="button" className="tres-mini" onClick={() => setView((v) => ({ ...v, zoom: Math.min(4, v.zoom * 1.25) }))} aria-label="Zoomer">+</button>
        <button type="button" className="tres-mini" onClick={fitView} title="Vue d’ensemble">⤢</button>
        <span className="tres-save" data-state={readOnly ? 'readonly' : saveState}>
          {readOnly ? 'Lecture seule' : saveState === 'saving' ? 'Enregistrement…' : saveState === 'error' ? 'Erreur d’enregistrement' : 'Enregistré'}
        </span>
      </div>
      <div className="tres-body">
        <div
          className={`tres-canvas-wrap${readOnly ? '' : ' skouar-drop-zone'}`}
          ref={wrapRef}
          data-drop-target=""
          onDragOver={(e) => {
            if (!readOnly && e.dataTransfer.types.includes('Files')) e.preventDefault()
          }}
          onDrop={onDrop}
        >
          <canvas
            ref={canvasRef}
            className="tres-canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onWheel={onWheel}
            aria-label="Planche"
            aria-description={readOnly ? undefined : 'Zone de dépôt d’images'}
          />
        </div>
        <aside className="tres-layers" aria-label="Éléments de la planche">
          <div className="tres-layers-head">
            <button type="button" className={`tres-mini${panel === 'objects' ? ' active' : ''}`} onClick={() => setPanel('objects')}>
              Éléments ({board.items.length})
            </button>
            <button type="button" className={`tres-mini${panel === 'props' ? ' active' : ''}`} onClick={() => setPanel('props')} disabled={!selOne}>
              Propriétés
            </button>
          </div>
          {panel === 'objects' && (
            <ul className="tres-layer-list" aria-label="Liste des éléments">
              {[...board.items].reverse().map((it) => (
                <li key={it.id}>
                  <button
                    type="button"
                    className={`tres-obj-row${selected.has(it.id) ? ' active' : ''}`}
                    onClick={() => setSelected(new Set([it.id]))}
                    onDoubleClick={() => {
                      if (it.kind === 'frame') setEditingFrame(it as FrameItem)
                    }}
                  >
                    {itemLabel(it)}
                  </button>
                  {it.kind === 'frame' && (
                    <button type="button" className="tres-mini" aria-label={`Ouvrir le cadre ${it.name}`} onClick={() => setEditingFrame(it as FrameItem)}>
                      ✏️
                    </button>
                  )}
                  {it.kind === 'image' && (
                    <button type="button" className="tres-mini" aria-label={`Voir en grand ${itemLabel(it)}`} onClick={() => void viewBoardImage(it as ImageItem)}>
                      🔍
                    </button>
                  )}
                  <button type="button" className="tres-mini" aria-label={`Supprimer ${itemLabel(it)}`} onClick={() => { apply(removeItems(board, [it.id])); setSelected((s) => { const n = new Set(s); n.delete(it.id); return n }) }}>
                    ×
                  </button>
                </li>
              ))}
              {board.items.length === 0 && <li className="tres-side-hint">Planche vide — dépose des images ou ajoute une note, une référence, un nuancier ou un cadre.</li>}
            </ul>
          )}
          {pistes.length > 0 && (
            <div className="tres-pistes">
              <p className="tres-side-label">Pistes ({pistes.length})</p>
              <ul className="tres-layer-list">
                {pistes.map((p) => {
                  const fr = board.items.find((it) => it.kind === 'frame' && (it as FrameItem).drawingId === p.drawingId) as FrameItem | undefined
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="tres-obj-row"
                        onClick={() => {
                          if (fr) {
                            setEditingPiste(p)
                            setEditingFrame(fr)
                          }
                        }}
                      >
                        ✨ {p.name} ({p.refItemIds.length} réf.)
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {panel === 'props' && selOne && (
            <div className="tres-sel-info">
              <p>{itemLabel(selOne)}</p>
              {(['x', 'y', 'w', 'h'] as const).map((k) => (
                <label key={k} className="tres-field">
                  <span>{k.toUpperCase()} {Math.round(selOne[k])}</span>
                  <input type="number" value={Math.round(selOne[k])} aria-label={k} onChange={(e) => apply(updateItem(board, selOne.id, { [k]: Number(e.target.value) } as Partial<BoardItem>))} />
                </label>
              ))}
              <label className="tres-field">
                <span>Rotation {Math.round((selOne.rotation * 180) / Math.PI)}°</span>
                <input type="range" min={-180} max={180} value={Math.round((selOne.rotation * 180) / Math.PI)} aria-label="Rotation" onChange={(e) => apply(setItemRotation(board, [selOne.id], (Number(e.target.value) * Math.PI) / 180))} />
              </label>
              {selOne.kind === 'note' && (
                <textarea aria-label="Texte de la note" value={selOne.text} onChange={(e) => apply(updateItem(board, selOne.id, { text: e.target.value } as Partial<BoardItem>))} />
              )}
              {selOne.kind === 'ref' && (
                <>
                  <input aria-label="Titre de la référence" value={selOne.title} onChange={(e) => apply(updateItem(board, selOne.id, { title: e.target.value } as Partial<BoardItem>))} />
                  <input aria-label="URL de la référence" placeholder="https://… (ouverte uniquement sur demande explicite)" value={selOne.url} onChange={(e) => apply(updateItem(board, selOne.id, { url: e.target.value } as Partial<BoardItem>))} />
                  <input aria-label="Tags (séparés par des virgules)" value={selOne.tags.join(', ')} onChange={(e) => apply(updateItem(board, selOne.id, { tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) } as Partial<BoardItem>))} />
                </>
              )}
              {selOne.kind === 'swatch' && (
                <div className="tres-swatch">
                  <div className="tres-swatch-actions">
                    <button
                      type="button"
                      className={`tres-mini${pickFor === selOne.id ? ' active' : ''}`}
                      disabled={readOnly || (pickFor !== null && pickFor !== selOne.id) || !board.items.some((i) => i.kind === 'image')}
                      onClick={() => setPickFor(pickFor === selOne.id ? null : selOne.id)}
                    >
                      {pickFor === selOne.id ? '… clique une image pour prélever' : '💉 Ajouter la couleur prélevée'}
                    </button>
                    {pickFor === selOne.id && (
                      <button type="button" className="tres-mini" onClick={() => setPickFor(null)}>
                        Annuler
                      </button>
                    )}
                  </div>
                  <ul className="tres-swatch-list" aria-label="Couleurs du nuancier">
                    {selOne.colors.map((c, i) => {
                      const src = selOne.colorSources?.[i] ?? null
                      return (
                        <li key={`${c}-${i}`}>
                          <span className="tres-chip" style={{ background: c }} aria-hidden="true" />
                          <code>{c}</code>
                          {src && (
                            <button
                              type="button"
                              className="tres-mini"
                              aria-label={`Voir la source de ${c}`}
                              onClick={() => {
                                const it = board.items.find((x) => x.kind === 'image' && (x as ImageItem).mediaId === src.mediaId)
                                if (it) {
                                  setSelected(new Set([it.id]))
                                  setPanel('objects')
                                  notify('Source : image sélectionnée sur la planche')
                                } else {
                                  notify('Image source retirée de la planche — la pastille reste utilisable')
                                }
                              }}
                            >
                              Voir la source
                            </button>
                          )}
                          <button type="button" className="tres-mini" disabled={readOnly} aria-label={`Variante plus claire de ${c}`} onClick={() => addVariant(selOne, c, 'lighter')}>
                            Plus claire
                          </button>
                          <button type="button" className="tres-mini" disabled={readOnly} aria-label={`Variante plus sombre de ${c}`} onClick={() => addVariant(selOne, c, 'darker')}>
                            Plus sombre
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}

export { BOARD_TEMPLATES }
