import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '../../shared/notify'
import { uid } from '../../shared/db'
import { onCmd } from '../../shared/cmdbar'
import type { Drawing, StrokePoint, TresObject, Vec } from './model'
import { newDrawing, newLayer, visibleObjects } from './model'
import {
  addLayer,
  addObject,
  canRedo,
  canUndo,
  commit,
  hitTest,
  initHistory,
  lassoSelect,
  moveLayer,
  moveObjects,
  newShape,
  newStroke,
  newText,
  objectsBounds,
  redo,
  removeObjects,
  renameLayer,
  recolorObjects,
  resizeShape,
  setLayerFlag,
  setRotation,
  setStudyLayer,
  undo,
  type History
} from './engine'
import { applyView, drawDrawing, identityView, renderPng, toWorld, type ViewTransform } from './render'
import { loadDrawing, saveDrawing, type TresSettings } from './store'
import { drawingToSvg } from './export'
import { sendBlobToTrameflash } from '../../shared/handoff'
import { notify as notify2 } from '../../shared/notify'

type Tool = 'pencil' | 'eraser' | 'select' | 'lasso' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'text' | 'eyedropper'

interface Props {
  projectId: string
  drawingId: string
  settings: TresSettings
  onSettings: (patch: Partial<TresSettings>) => void
  onRenamed: (name: string) => void
  onAddBoardAround?: () => void
  refs?: { id: string; label: string; mediaId?: string }[]
  refNote?: string
  onRefNote?: (note: string) => void
  images?: Map<string, HTMLImageElement>
  onClose?: () => void
  readOnly?: boolean
}

const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: 'pencil', label: 'Crayon', icon: '✏️' },
  { id: 'eraser', label: 'Gomme', icon: '🩹' },
  { id: 'select', label: 'Sélection', icon: '🖱️' },
  { id: 'lasso', label: 'Lasso', icon: '〰️' },
  { id: 'rect', label: 'Rectangle', icon: '▭' },
  { id: 'ellipse', label: 'Ellipse', icon: '⬭' },
  { id: 'line', label: 'Ligne', icon: '📏' },
  { id: 'arrow', label: 'Flèche', icon: '➡️' },
  { id: 'text', label: 'Texte', icon: '🔤' },
  { id: 'eyedropper', label: 'Pipette', icon: '💧' }
]

export default function SketchView({ projectId, drawingId, settings, onRenamed, onAddBoardAround, refs, refNote, onRefNote, images, onClose, readOnly = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [hist, setHist] = useState<History | null>(null)
  const [tool, setTool] = useState<Tool>('pencil')
  const [color, setColor] = useState('#1e293b')
  const [width, setWidth] = useState(4)
  const [opacity, setOpacity] = useState(1)
  const [fill, setFill] = useState<string | null>('#fbbf24')
  const [view, setView] = useState<ViewTransform>(identityView())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [draft, setDraft] = useState<TresObject | null>(null)
  const [lasso, setLasso] = useState<Vec[] | null>(null)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [zoomLabel, setZoomLabel] = useState(100)
  const [textAt, setTextAt] = useState<Vec | null>(null)
  const [refsOpen, setRefsOpen] = useState(true)
  const [includeStudy, setIncludeStudy] = useState(false)
  const dragRef = useRef<null | {
    mode: 'draw' | 'erase' | 'move' | 'lasso' | 'pan' | 'shape' | 'rotate' | 'resize'
    start: Vec
    last: Vec
    points?: StrokePoint[]
    shapeStart?: Vec
    orig?: Drawing
    moved?: boolean
    handle?: string
  }>(null)
  const histRef = useRef<History | null>(null)
  histRef.current = hist
  const viewRef = useRef(view)
  viewRef.current = view
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const d = hist?.present

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !histRef.current) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    drawDrawing(ctx, histRef.current.present, viewRef.current, { selection: selected, draft, lasso, excludeStudy: !includeStudy, images })
  }, [selected, draft, lasso])

  useEffect(() => {
    redraw()
  }, [redraw, hist])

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
    let alive = true
    loadDrawing(drawingId)
      .then((loaded) => {
        if (!alive) return
        setHist(initHistory(loaded ?? newDrawing(drawingId, 'Croquis', uid())))
      })
      .catch(() => {
        if (alive) {
          notify('Lecture du croquis impossible — feuille neuve en mémoire, rien n’est écrasé')
          setHist(initHistory(newDrawing(drawingId, 'Croquis', uid())))
        }
      })
    return () => {
      alive = false
    }
  }, [drawingId])

  const persist = useCallback((dr: Drawing) => {
    if (readOnly) return
    setSaveState('saving')
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveDrawing(projectId, dr)
        .then(() => setSaveState('saved'))
        .catch(() => setSaveState('error'))
    }, 400)
  }, [projectId, readOnly])

  const apply = useCallback((next: Drawing, opts: { save?: boolean } = {}) => {
    setHist((h) => {
      if (!h) return h
      const nh = commit(h, next)
      if (opts.save !== false) persist(next)
      return nh
    })
  }, [persist])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (t && t.closest('input, textarea, select, [contenteditable="true"]')) return
      if (readOnly) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        setHist((h) => {
          if (!h) return h
          const nh = e.shiftKey ? redo(h) : undo(h)
          if (nh !== h) persist(nh.present)
          return nh
        })
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        setHist((h) => (h ? redo(h) : h))
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selected.size) {
          e.preventDefault()
          setHist((h) => (h ? commit(h, removeObjects(h.present, [...selected])) : h))
          setSelected(new Set())
        }
        return
      }
      const arrows: Record<string, Vec> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }
      if (arrows[e.key] && selected.size && histRef.current) {
        e.preventDefault()
        const delta = arrows[e.key]
        setHist((h) => (h ? commit(h, moveObjects(h.present, [...selected], delta)) : h))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected, persist, readOnly])

  useEffect(() => {
    return onCmd<{ type: string }>('tres', (command) => {
      if (command.type !== 'export-svg') return
      const h = histRef.current
      if (!h) return
      const blob = new Blob([drawingToSvg(h.present, !includeStudy)], { type: 'image/svg+xml' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${h.present.name.replace(/\s+/g, '-').toLowerCase() || 'croquis'}.svg`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      notify('SVG exporté (géométries vectorielles conservées)')
    })
  }, [includeStudy])

  useEffect(() => {
    return onCmd<{ type: string }>('tres', async (command) => {
      if (command.type !== 'export-to-trameflash') return
      const h = histRef.current
      if (!h) return
      const blob = new Blob([drawingToSvg(h.present, !includeStudy)], { type: 'image/svg+xml' })
      const name = `${h.present.name.replace(/\s+/g, '-').toLowerCase() || 'croquis'}.svg`
      const { stored, downloaded } = await sendBlobToTrameflash(blob, name, 'tres')
      notify2(stored ? 'Envoyé dans la boîte de réception de Trameflash 🎬' : `Téléchargé (${name}) — importe-le dans Trameflash (trop lourd pour le transfert direct)`)
      void downloaded
    })
  }, [includeStudy])

  useEffect(() => {
    return onCmd<{ type: string }>('tres', (command) => {
      if (command.type !== 'export-png') return
      const h = histRef.current
      if (!h) return
      void renderPng(h.present, 2, true, !includeStudy, images).then((blob) => {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `${h.present.name.replace(/\s+/g, '-').toLowerCase() || 'croquis'}.png`
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 4000)
        notify('PNG exporté')
      }).catch(() => notify('Export PNG impossible'))
    })
  }, [includeStudy, images])

  const toLocal = (e: PointerEvent | React.PointerEvent): Vec => {
    const canvas = canvasRef.current!
    const r = canvas.getBoundingClientRect()
    return toWorld(viewRef.current, e.clientX - r.left, e.clientY - r.top)
  }

  const topHit = (p: Vec): TresObject | null => {
    const h = histRef.current
    if (!h) return null
    const objs = visibleObjects(h.present)
    for (let i = objs.length - 1; i >= 0; i--) {
      if (hitTest(objs[i], p)) return objs[i]
    }
    return null
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    if (!histRef.current) return
    const canvas = canvasRef.current!
    canvas.setPointerCapture(e.pointerId)
    const p = toLocal(e)
    if (e.button === 1 || (e.button === 0 && e.shiftKey && tool !== 'pencil')) {
      dragRef.current = { mode: 'pan', start: { x: e.clientX, y: e.clientY }, last: { x: e.clientX, y: e.clientY } }
      return
    }
    if (readOnly) return
    const h = histRef.current.present
    const layerId = h.layers[h.layers.length - 1]?.id ?? ''
    if (tool === 'pencil') {
      dragRef.current = { mode: 'draw', start: p, last: p, points: [{ x: p.x, y: p.y, p: e.pressure > 0 ? e.pressure : 1 }] }
    } else if (tool === 'eraser') {
      const hit = topHit(p)
      if (hit) {
        setHist((hh) => (hh ? commit(hh, removeObjects(hh.present, [hit.id])) : hh))
      }
      dragRef.current = { mode: 'erase', start: p, last: p, orig: h, moved: !!hit }
    } else if (tool === 'select') {
      const hit = topHit(p)
      if (hit) {
        const nextSel = selected.has(hit.id) ? selected : new Set([hit.id])
        if (!selected.has(hit.id)) setSelected(nextSel)
        dragRef.current = { mode: 'move', start: p, last: p, orig: h, moved: false }
      } else {
        setSelected(new Set())
        dragRef.current = { mode: 'move', start: p, last: p, orig: h, moved: false }
      }
    } else if (tool === 'lasso') {
      dragRef.current = { mode: 'lasso', start: p, last: p }
      setLasso([p])
    } else if (tool === 'rect' || tool === 'ellipse' || tool === 'line' || tool === 'arrow') {
      dragRef.current = { mode: 'shape', start: p, last: p, shapeStart: p }
      setDraft(newShape('__draft__', layerId, tool, p.x, p.y, 1, 1, fill, color, Math.max(1, width), ))
    } else if (tool === 'text') {
      setTextAt(p)
    } else if (tool === 'eyedropper') {
      const ctx = canvas.getContext('2d')!
      const r = canvas.getBoundingClientRect()
      const data = ctx.getImageData(e.clientX - r.left, e.clientY - r.top, 1, 1).data
      const hex = `#${[data[0], data[1], data[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`
      setColor(hex)
      setFill(hex)
      notify(`Couleur prélevée : ${hex}`)
      setTool('pencil')
    }
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    const drag = dragRef.current
    if (!drag || !histRef.current) return
    const p = toLocal(e)
    if (drag.mode === 'pan') {
      const dx = e.clientX - drag.last.x
      const dy = e.clientY - drag.last.y
      drag.last = { x: e.clientX, y: e.clientY }
      setView((v) => ({ ...v, ox: v.ox + dx, oy: v.oy + dy }))
      return
    }
    if (drag.mode === 'draw' && drag.points) {
      const pt = { x: p.x, y: p.y, p: e.pressure > 0 ? e.pressure : 1 }
      const last = drag.points[drag.points.length - 1]
      if (Math.hypot(pt.x - last.x, pt.y - last.y) > 0.5) {
        drag.points.push(pt)
        const h = histRef.current.present
        const layerId = h.layers[h.layers.length - 1]?.id ?? ''
        setDraft(newStroke('__draft__', layerId, color, width, opacity, [...drag.points]))
      }
      return
    }
    if (drag.mode === 'erase') {
      const hit = topHit(p)
      if (hit) {
        setHist((hh) => (hh ? commit(hh, removeObjects(hh.present, [hit.id])) : hh))
        drag.moved = true
      }
      drag.last = p
      return
    }
    if (drag.mode === 'lasso' && lasso) {
      setLasso([...lasso, p])
      drag.last = p
      return
    }
    if (drag.mode === 'shape' && drag.shapeStart) {
      const h = histRef.current.present
      const layerId = h.layers[h.layers.length - 1]?.id ?? ''
      setDraft(newShape('__draft__', layerId, tool as 'rect', drag.shapeStart.x, drag.shapeStart.y, p.x - drag.shapeStart.x, p.y - drag.shapeStart.y, fill, color, Math.max(1, width)))
      return
    }
    if (drag.mode === 'move' && drag.orig) {
      const dx = p.x - drag.start.x
      const dy = p.y - drag.start.y
      if (Math.abs(dx) + Math.abs(dy) > 0.5) drag.moved = true
      if (drag.moved && selected.size) {
        setHist((hh) => (hh ? { ...hh, present: moveObjects(drag.orig!, [...selected], { x: dx, y: dy }) } : hh))
      }
      drag.last = p
    }
  }

  const onPointerUp = (e: React.PointerEvent): void => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || !histRef.current) return
    const p = toLocal(e)
    if (drag.mode === 'draw' && drag.points && drag.points.length) {
      const h = histRef.current.present
      const layerId = h.layers[h.layers.length - 1]?.id ?? ''
      const stroke = newStroke(uid(), layerId, color, width, opacity, drag.points)
      apply(addObject(h, stroke))
      setDraft(null)
      return
    }
    if (drag.mode === 'erase' && drag.moved) {
      persist(histRef.current?.present)
      return
    }
    if (drag.mode === 'lasso' && lasso && lasso.length > 2) {
      const h = histRef.current.present
      const sel = lassoSelect(visibleObjects(h), lasso)
      setSelected(new Set(sel.map((o) => o.id)))
      setLasso(null)
      return
    }
    if (drag.mode === 'shape' && drag.shapeStart) {
      const w = p.x - drag.shapeStart.x
      const hgt = p.y - drag.shapeStart.y
      if (Math.abs(w) > 3 || Math.abs(hgt) > 3) {
        const h = histRef.current.present
        const layerId = h.layers[h.layers.length - 1]?.id ?? ''
        const sh = newShape(uid(), layerId, tool as 'rect' | 'ellipse' | 'line' | 'arrow', drag.shapeStart.x, drag.shapeStart.y, w, hgt, fill, color, Math.max(1, width))
        apply(addObject(h, sh))
      }
      setDraft(null)
      return
    }
    if (drag.mode === 'move' && drag.moved && drag.orig && selected.size) {
      persist(histRef.current?.present)
    }
  }

  const onWheel = (e: React.WheelEvent): void => {
    const canvas = canvasRef.current!
    const r = canvas.getBoundingClientRect()
    const sx = e.clientX - r.left
    const sy = e.clientY - r.top
    setView((v) => {
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
      const zoom = Math.min(8, Math.max(0.1, v.zoom * factor))
      const k = zoom / v.zoom
      return { zoom, ox: sx - (sx - v.ox) * k, oy: sy - (sy - v.oy) * k }
    })
    setZoomLabel(Math.round(viewRef.current.zoom * 100))
  }

  useEffect(() => {
    setZoomLabel(Math.round(view.zoom * 100))
  }, [view.zoom])

  const fitView = (): void => {
    const wrap = wrapRef.current
    const h = histRef.current
    if (!wrap || !h) return
    const z = Math.min(wrap.clientWidth / h.present.w, wrap.clientHeight / h.present.h) * 0.92
    setView({ zoom: z, ox: (wrap.clientWidth - h.present.w * z) / 2, oy: (wrap.clientHeight - h.present.h * z) / 2 })
  }

  const useAsStudy = (mediaId: string): void => {
    setHist((h) => {
      if (!h) return h
      let d = h.present
      const studyId = uid()
      d = commit(h, addLayer(d, studyId, 'Étude')).present
      d = setStudyLayer(d, studyId, mediaId, 0.5)
      const drawId = uid()
      d = addLayer(d, drawId, 'Dessin')
      return commit({ past: h.past, present: d, future: [] }, d)
    })
    notify('Calque d’étude ajouté — le dessin se fait sur le calque au-dessus')
  }

  const commitText = (value: string): void => {
    if (textAt && value.trim() && histRef.current) {
      const h = histRef.current.present
      const layerId = h.layers[h.layers.length - 1]?.id ?? ''
      const t = newText(uid(), layerId, textAt.x, textAt.y, value.trim(), 28, color)
      apply(addObject(h, t))
    }
    setTextAt(null)
  }

  if (!d) return <section className="tres-view"><p className="tres-empty">Chargement…</p></section>

  return (
    <section className="tres-view">
      {readOnly && <p className="tres-readonly" role="status">Lecture seule — ce projet est en cours d'édition dans un autre onglet.</p>}
      <div className="tres-toolbar" role="toolbar" aria-label="Outils de dessin">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`tres-tool${tool === t.id ? ' active' : ''}`}
            aria-pressed={tool === t.id}
            title={t.label}
            aria-label={t.label}
            disabled={readOnly}
            onClick={() => setTool(t.id)}
          >
            <span aria-hidden>{t.icon}</span>
          </button>
        ))}
        <span className="tres-sep" />
        <label className="tres-field" title="Couleur">
          <span>Couleur</span>
          <input type="color" value={color} aria-label="Couleur" onChange={(e) => setColor(e.target.value)} />
        </label>
        <label className="tres-field" title="Remplissage des formes (aucun = contour seul)">
          <span>Rempl.</span>
          <input type="color" value={fill ?? '#ffffff'} aria-label="Couleur de remplissage" onChange={(e) => setFill(e.target.value)} />
        </label>
        <button type="button" className={`tres-mini${fill === null ? ' active' : ''}`} title="Sans remplissage" onClick={() => setFill(fill === null ? '#fbbf24' : null)}>
          ∅
        </button>
        <label className="tres-field wide" title="Épaisseur">
          <span>Épaisseur {width}px</span>
          <input type="range" min={1} max={60} value={width} aria-label="Épaisseur" onChange={(e) => setWidth(Number(e.target.value))} />
        </label>
        <label className="tres-field wide" title="Opacité">
          <span>Opacité {Math.round(opacity * 100)}%</span>
          <input type="range" min={5} max={100} value={Math.round(opacity * 100)} aria-label="Opacité" onChange={(e) => setOpacity(Number(e.target.value) / 100)} />
        </label>
        <span className="tres-sep" />
        <button type="button" className="tres-mini" disabled={readOnly || !canUndo(hist)} title="Annuler (Ctrl+Z)" aria-label="Annuler" onClick={() => setHist((h) => (h ? undo(h) : h))}>
          ↶
        </button>
        <button type="button" className="tres-mini" disabled={readOnly || !canRedo(hist)} title="Rétablir (Ctrl+Maj+Z)" aria-label="Rétablir" onClick={() => setHist((h) => (h ? redo(h) : h))}>
          ↷
        </button>
        <span className="tres-sep" />
        {onClose && (
          <button type="button" className="tres-mini" title="Retour à la planche" onClick={onClose}>
            ← Planche
          </button>
        )}
        {onAddBoardAround && (
          <button type="button" className="tres-mini" title="Ajouter une planche autour de ce croquis" onClick={onAddBoardAround}>
            🗂️ Planche autour
          </button>
        )}
        <button type="button" className="tres-mini" onClick={() => setView((v) => ({ ...v, zoom: Math.max(0.1, v.zoom / 1.25) }))} aria-label="Dézoomer">−</button>
        <span className="tres-zoom" aria-live="polite">{zoomLabel}%</span>
        <button type="button" className="tres-mini" onClick={() => setView((v) => ({ ...v, zoom: Math.min(8, v.zoom * 1.25) }))} aria-label="Zoomer">+</button>
        <button type="button" className="tres-mini" onClick={fitView} title="Ajuster à la feuille">⤢</button>
        <span className="tres-save" data-state={readOnly ? 'readonly' : saveState}>
          {readOnly ? 'Lecture seule' : saveState === 'saving' ? 'Enregistrement…' : saveState === 'error' ? 'Erreur d’enregistrement' : 'Enregistré'}
        </span>
      </div>
      <div className="tres-body">
        <div className="tres-canvas-wrap" ref={wrapRef}>
          <canvas
            ref={canvasRef}
            className="tres-canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onWheel={onWheel}
            aria-label="Zone de dessin"
          />
          {textAt && (
            <input
              className="tres-text-input"
              style={{ left: view.ox + textAt.x * view.zoom, top: view.oy + textAt.y * view.zoom, fontSize: 28 * view.zoom }}
              autoFocus
              aria-label="Texte de l’annotation"
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitText((e.target as HTMLInputElement).value)
                if (e.key === 'Escape') setTextAt(null)
              }}
              onBlur={(e) => commitText(e.target.value)}
            />
          )}
        </div>
        <aside className="tres-layers" aria-label="Calques">
          {refs && refs.length > 0 && (
            <div className="tres-refs">
              <div className="tres-layers-head">
                <strong>Références ({refs.length})</strong>
                <button type="button" className="tres-mini" aria-expanded={refsOpen} aria-label={refsOpen ? 'Replier les références' : 'Déplier les références'} onClick={() => setRefsOpen(!refsOpen)}>
                  {refsOpen ? '−' : '+'}
                </button>
              </div>
              {refsOpen && (
                <>
                  <ul className="tres-layer-list">
                    {refs.map((r) => (
                      <li key={r.id}>
                        <span className="tres-obj-row">{r.label}</span>
                        {r.mediaId && (
                          <button type="button" className="tres-mini" title="Utiliser comme calque d’étude (exclu de l’export par défaut)" onClick={() => useAsStudy(r.mediaId!)}>
                            👁 Étude
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <textarea aria-label="Note de la piste" placeholder="Note propre à la piste…" value={refNote ?? ''} onChange={(e) => onRefNote?.(e.target.value)} />
                </>
              )}
            </div>
          )}
          <div className="tres-layers-head">
            <strong>Calques</strong>
            <button
              type="button"
              className="tres-mini"
              aria-label="Nouveau calque"
              title="Nouveau calque"
              onClick={() => {
                const id = uid()
                setHist((h) => (h ? commit(h, addLayer(h.present, id, `Calque ${h.present.layers.length + 1}`)) : h))
              }}
            >
              +
            </button>
          </div>
          <ul className="tres-layer-list">
            {[...d.layers].reverse().map((l) => (
              <li key={l.id} className={`tres-layer${l.locked ? ' locked' : ''}`}>
                <button type="button" className="tres-layer-eye" aria-label={l.visible ? 'Masquer le calque' : 'Afficher le calque'} onClick={() => setHist((h) => (h ? commit(h, setLayerFlag(h.present, l.id, { visible: !l.visible })) : h))}>
                  {l.visible ? '👁' : '🚫'}
                </button>
                <input
                  className="tres-layer-name"
                  value={l.name}
                  aria-label={`Nom du calque ${l.name}`}
                  onChange={(e) => setHist((h) => (h ? { ...h, present: renameLayer(h.present, l.id, e.target.value) } : h))}
                />
                <button type="button" className="tres-mini" aria-label="Verrouiller/déverrouiller" onClick={() => setHist((h) => (h ? commit(h, setLayerFlag(h.present, l.id, { locked: !l.locked })) : h))}>
                  {l.locked ? '🔒' : '🔓'}
                </button>
                <button type="button" className="tres-mini" aria-label="Monter le calque" onClick={() => setHist((h) => (h ? commit(h, moveLayer(h.present, l.id, 1)) : h))}>
                  ↑
                </button>
                <button type="button" className="tres-mini" aria-label="Descendre le calque" onClick={() => setHist((h) => (h ? commit(h, moveLayer(h.present, l.id, -1)) : h))}>
                  ↓
                </button>
              </li>
            ))}
          </ul>
          <label className="tres-field check">
            <input type="checkbox" checked={includeStudy} onChange={(e) => setIncludeStudy(e.target.checked)} aria-label="Inclure les calques d’étude dans l’export" />
            <span>Inclure les calques d’étude dans l’export</span>
          </label>
          <div className="tres-sel-info">
            {selected.size > 0 ? (
              <>
                <p>{selected.size} objet(s) sélectionné(s)</p>
                <label className="tres-field">
                  <span>Recolorer</span>
                  <input type="color" value={color} aria-label="Recolorer la sélection" onChange={(e) => { setColor(e.target.value); setHist((h) => (h ? commit(h, recolorObjects(h.present, [...selected], e.target.value)) : h)) }} />
                </label>
                <label className="tres-field">
                  <span>Rotation {Math.round((histRef.current?.present.objects.find((o) => selected.has(o.id))?.rotation ?? 0) * 180 / Math.PI)}°</span>
                  <input type="range" min={-180} max={180} value={Math.round(((histRef.current?.present.objects.find((o) => selected.has(o.id))?.rotation ?? 0) * 180) / Math.PI)} aria-label="Rotation de la sélection" onChange={(e) => setHist((h) => (h ? commit(h, setRotation(h.present, [...selected], (Number(e.target.value) * Math.PI) / 180)) : h))} />
                </label>
                {(() => {
                  const first = histRef.current?.present.objects.find((o) => selected.has(o.id))
                  if (first && first.kind === 'shape') {
                    return (
                      <>
                        <label className="tres-field">
                          <span>Largeur {Math.round(first.w)}</span>
                          <input type="range" min={1} max={2000} value={Math.round(first.w)} aria-label="Largeur" onChange={(e) => setHist((h) => (h ? commit(h, resizeShape(h.present, first.id, Number(e.target.value), first.h)) : h))} />
                        </label>
                        <label className="tres-field">
                          <span>Hauteur {Math.round(first.h)}</span>
                          <input type="range" min={1} max={2000} value={Math.round(first.h)} aria-label="Hauteur" onChange={(e) => setHist((h) => (h ? commit(h, resizeShape(h.present, first.id, first.w, Number(e.target.value))) : h))} />
                        </label>
                      </>
                    )
                  }
                  return null
                })()}
              </>
            ) : (
              <p className="tres-side-hint">Aucun objet sélectionné. {d.objects.length} objet(s) sur {d.layers.length} calque(s).</p>
            )}
          </div>
        </aside>
      </div>
    </section>
  )
}
