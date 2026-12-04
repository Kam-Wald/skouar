import { useEffect, useRef, useState } from 'react'
import { clampN, layerBounds, outDims, snapCoord, toImageRect, topHit, type EditState, type Layer, type Rect } from '../logic'
import { fitScale, loadBitmap, renderEdit } from '../render'
import type { SkImage } from '../store'

export type StageMode = 'none' | 'crop' | 'line' | 'magic' | 'pipette' | 'layer'

export type StageAction =
  | { type: 'crop'; rect: Rect }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'magic'; x: number; y: number }
  | { type: 'pipette'; x: number; y: number }
  | { type: 'layerSelect'; id: string | null }
  | { type: 'layerPatch'; id: string; patch: Record<string, unknown> }

const measurePx = (t: string, px: number): number => t.length * px * 0.5
const r4 = (n: number): number => Math.round(n * 10000) / 10000

interface Props {
  img: SkImage
  src: Blob
  orig: Blob
  st: EditState
  zoom: number | 'fit'
  mode: StageMode
  compare: boolean
  comparePos: number
  sel: string | null
  tick: number
  onAction: (a: StageAction) => void
  onZoom: (z: number | 'fit') => void
}

export default function CanvasStage({ img, src, orig, st, zoom, mode, compare, comparePos, sel, tick, onAction, onZoom }: Props): JSX.Element {
  const wrapRef = useRef<HTMLDivElement>(null)
  const cvRef = useRef<HTMLCanvasElement>(null)
  const cvOrigRef = useRef<HTMLCanvasElement>(null)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || typeof ResizeObserver === 'undefined') return
    const resize = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      setViewport((previous) => previous.width === width && previous.height === height ? previous : { width, height })
    })
    resize.observe(wrap)
    return () => resize.disconnect()
  }, [])
  const [disp, setDisp] = useState({ w: 0, h: 0, z: 1 })
  const [drag, setDrag] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const dragRef = useRef<{ x1: number; y1: number } | null>(null)
  const layerDrag = useRef<{ id: string; zone: 'move' | 'resize' | 'rotate'; startX: number; startY: number; orig: Rect; origLayer: Layer; alt: boolean } | null>(null)

  const d = outDims(img.w, img.h, st)

  useEffect(() => {
    let dead = false
    const target = compare ? orig : src
    void loadBitmap(target)
      .then((bmp) => {
        if (dead) return
        const eff = compare ? { ...st, filter: { ...st.filter }, frame: { ...st.frame }, layers: [] } : st
        const off = renderEdit(bmp, compare ? { ...eff, crop: null, size: null, rot: 0, fineRot: 0, flipH: false, flipV: false } : st, 1600)
        const dd = outDims(img.w, img.h, compare ? { ...eff, crop: null, size: null, rot: 0, fineRot: 0, flipH: false, flipV: false } : st)
        const maxW = viewport.width || 900
        const maxH = viewport.height || 600
        const z = zoom === 'fit' ? fitScale(dd.w, dd.h, maxW, maxH) : zoom
        const cv = compare ? cvOrigRef.current : cvRef.current
        if (!cv) return
        cv.width = Math.max(1, Math.round(dd.w * z))
        cv.height = Math.max(1, Math.round(dd.h * z))
        const ctx = cv.getContext('2d')
        if (ctx) ctx.drawImage(off, 0, 0, cv.width, cv.height)
        setDisp({ w: cv.width, h: cv.height, z })
      })
      .catch(() => undefined)
    return () => {
      dead = true
    }
  }, [img, src, orig, st, zoom, compare, tick, viewport])

  useEffect(() => {
    if (!compare) return
    let dead = false
    void loadBitmap(src)
      .then((bmp) => {
        if (dead) return
        const off = renderEdit(bmp, st, 1600)
        const cv = cvRef.current
        if (!cv) return
        cv.width = Math.max(1, Math.round(d.w * disp.z))
        cv.height = Math.max(1, Math.round(d.h * disp.z))
        const ctx = cv.getContext('2d')
        if (ctx) ctx.drawImage(off, 0, 0, cv.width, cv.height)
      })
      .catch(() => undefined)
    return () => {
      dead = true
    }
  }, [compare, src, st, disp.z, d.w, d.h])

  const toImage = (e: React.PointerEvent | React.MouseEvent): { x: number; y: number } => {
    const cv = cvRef.current
    const rect = cv?.getBoundingClientRect()
    const sx = rect && rect.width > 0 ? rect.width : cv?.width || 1
    const sy = rect && rect.height > 0 ? rect.height : cv?.height || 1
    const dW = compare ? img.w : outDims(img.w, img.h, st).w
    const dH = compare ? img.h : outDims(img.w, img.h, st).h
    const x = ((e.clientX - (rect?.left ?? 0)) / sx) * dW
    const y = ((e.clientY - (rect?.top ?? 0)) / sy) * dH
    return { x: Math.max(0, Math.min(dW, x)), y: Math.max(0, Math.min(dH, y)) }
  }

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (mode === 'none') return
    const p = toImage(e)
    if (e.altKey || mode === 'pipette') {
      onAction({ type: 'pipette', x: p.x, y: p.y })
      return
    }
    if (mode === 'magic') {
      onAction({ type: 'magic', x: p.x, y: p.y })
      return
    }
    if (mode === 'layer') {
      const hit = topHit(st.layers, p.x, p.y, d.w, d.h, measurePx)
      onAction({ type: 'layerSelect', id: hit })
      if (!hit) return
      const l = st.layers.find((x) => x.id === hit)!
      const b = layerBounds(l, d.w, d.h, measurePx)
      const sx = disp.w / d.w
      const sy = disp.h / d.h
      const brX = (b.x + b.w) * sx
      const brY = (b.y + b.h) * sy
      const topX = (b.x + b.w / 2) * sx
      const topY = b.y * sy
      const ex = e.clientX - (cvRef.current?.getBoundingClientRect().left ?? 0)
      const ey = e.clientY - (cvRef.current?.getBoundingClientRect().top ?? 0)
      let zone: 'move' | 'resize' | 'rotate' = 'move'
      if (Math.hypot(ex - brX, ey - brY) < 16) zone = 'resize'
      else if (Math.hypot(ex - topX, ey - topY) < 16) zone = 'rotate'
      layerDrag.current = { id: hit, zone, startX: p.x, startY: p.y, orig: b, origLayer: l, alt: e.altKey }
      setDrag({ x1: p.x, y1: p.y, x2: p.x, y2: p.y })
      ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
      return
    }
    dragRef.current = { x1: p.x, y1: p.y }
    setDrag({ x1: p.x, y1: p.y, x2: p.x, y2: p.y })
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (layerDrag.current) {
      const p = toImage(e)
      setDrag({ x1: layerDrag.current.startX, y1: layerDrag.current.startY, x2: p.x, y2: p.y })
      return
    }
    if (!dragRef.current || mode === 'none' || mode === 'magic' || mode === 'pipette' || mode === 'layer') return
    const p = toImage(e)
    setDrag({ x1: dragRef.current.x1, y1: dragRef.current.y1, x2: p.x, y2: p.y })
  }

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (layerDrag.current) {
      const ld = layerDrag.current
      layerDrag.current = null
      setDrag(null)
      const p = toImage(e)
      if (ld.zone === 'move') {
        const nx = snapCoord(ld.orig.x + (p.x - ld.startX), ld.orig.w, d.w, ld.alt) / d.w
        const ny = snapCoord(ld.orig.y + (p.y - ld.startY), ld.orig.h, d.h, ld.alt) / d.h
        onAction({ type: 'layerPatch', id: ld.id, patch: { x: r4(nx), y: r4(ny) } })
      } else if (ld.zone === 'resize') {
        const ol = ld.origLayer
        if (ol.kind === 'text' || ol.kind === 'sticker') {
          const scale = ld.orig.w > 0 ? (p.x - ld.orig.x) / ld.orig.w : 1
          onAction({ type: 'layerPatch', id: ld.id, patch: { size: r4(clampN(ol.size * scale, 0.01, 0.5)) } })
        } else {
          onAction({
            type: 'layerPatch',
            id: ld.id,
            patch: { w: r4(clampN((p.x - ld.orig.x) / d.w, 0.03, 1)), h: r4(clampN((p.y - ld.orig.y) / d.h, 0.03, 1)) }
          })
        }
      } else {
        const cx = ld.orig.x + ld.orig.w / 2
        const cy = ld.orig.y + ld.orig.h / 2
        const a0 = Math.atan2(ld.startY - cy, ld.startX - cx)
        const a1 = Math.atan2(p.y - cy, p.x - cx)
        onAction({ type: 'layerPatch', id: ld.id, patch: { rot: Math.round(ld.origLayer.rot + ((a1 - a0) * 180) / Math.PI) } })
      }
      return
    }
    if (!dragRef.current) return
    const p = toImage(e)
    const { x1, y1 } = dragRef.current
    dragRef.current = null
    setDrag(null)
    if (mode === 'crop') {
      const rect = toImageRect(
        { x: Math.min(x1, p.x), y: Math.min(y1, p.y), w: Math.abs(p.x - x1), h: Math.abs(p.y - y1) },
        disp.w || 1,
        disp.h || 1,
        d.w,
        d.h,
        null
      )
      onAction({ type: 'crop', rect })
    } else if (mode === 'line') {
      onAction({ type: 'line', x1, y1, x2: p.x, y2: p.y })
    }
  }

  const cropOverlay = drag && mode === 'crop' && disp.w > 0 && (
    <svg className="sk-stage-overlay" width={disp.w} height={disp.h} viewBox={`0 0 ${disp.w} ${disp.h}`} aria-hidden>
      <rect
        x={Math.min(drag.x1, drag.x2) / d.w * disp.w}
        y={Math.min(drag.y1, drag.y2) / d.h * disp.h}
        width={(Math.abs(drag.x2 - drag.x1) / d.w) * disp.w}
        height={(Math.abs(drag.y2 - drag.y1) / d.h) * disp.h}
        fill="rgba(5,150,105,0.15)"
        stroke="#059669"
        strokeWidth={2}
        strokeDasharray="6 4"
      />
      {[1 / 3, 2 / 3].map((t) => (
        <line key={`v${t}`} x1={disp.w * t} y1={0} x2={disp.w * t} y2={disp.h} stroke="rgba(5,150,105,0.5)" strokeWidth={1} />
      ))}
      {[1 / 3, 2 / 3].map((t) => (
        <line key={`h${t}`} x1={0} y1={disp.h * t} x2={disp.w} y2={disp.h * t} stroke="rgba(5,150,105,0.5)" strokeWidth={1} />
      ))}
    </svg>
  )

  const selLayer = sel ? st.layers.find((l) => l.id === sel) : undefined
  const selBounds = selLayer && mode === 'layer' && disp.w > 0 ? layerBounds(selLayer, d.w, d.h, measurePx) : null
  const layerOverlay = selBounds && (
    <svg className="sk-stage-overlay" width={disp.w} height={disp.h} viewBox={`0 0 ${disp.w} ${disp.h}`} aria-hidden>
      <rect
        x={(selBounds.x / d.w) * disp.w}
        y={(selBounds.y / d.h) * disp.h}
        width={(selBounds.w / d.w) * disp.w}
        height={(selBounds.h / d.h) * disp.h}
        fill="rgba(5,150,105,0.08)"
        stroke="#059669"
        strokeWidth={1.5}
        strokeDasharray="5 4"
      />
      <rect
        x={((selBounds.x + selBounds.w) / d.w) * disp.w - 7}
        y={((selBounds.y + selBounds.h) / d.h) * disp.h - 7}
        width={14}
        height={14}
        fill="#059669"
        stroke="#fff"
        strokeWidth={1.5}
      />
      <circle cx={((selBounds.x + selBounds.w / 2) / d.w) * disp.w} cy={(selBounds.y / d.h) * disp.h - 8} r={6} fill="#059669" stroke="#fff" strokeWidth={1.5} />
    </svg>
  )

  const lineOverlay = drag && mode === 'line' && disp.w > 0 && (
    <svg className="sk-stage-overlay" width={disp.w} height={disp.h} viewBox={`0 0 ${disp.w} ${disp.h}`} aria-hidden>
      <line x1={(drag.x1 / d.w) * disp.w} y1={(drag.y1 / d.h) * disp.h} x2={(drag.x2 / d.w) * disp.w} y2={(drag.y2 / d.h) * disp.h} stroke="#059669" strokeWidth={2} />
    </svg>
  )

  return (
    <div
      className={`sk-canvas-wrap${mode !== 'none' ? ' tool-' + mode : ''}`}
      ref={wrapRef}
      onWheel={(e) => {
        if (e.ctrlKey) {
          e.preventDefault()
          onZoom(zoom === 'fit' ? 1 : Math.min(4, Math.max(0.25, zoom * (e.deltaY < 0 ? 1.1 : 0.9))))
        }
      }}
    >
      {compare ? (
        <div className="sk-compare" style={{ width: disp.w, height: disp.h }}>
          <canvas ref={cvOrigRef} className="sk-canvas" aria-label={`Avant : ${img.name}`} />
          <div className="sk-compare-top" style={{ width: `${comparePos}%` }}>
            <canvas ref={cvRef} className="sk-canvas" aria-label={`Après : ${img.name}`} />
          </div>
        </div>
      ) : (
        <div className="sk-stage" style={{ width: disp.w, height: disp.h }}>
          <canvas
            ref={cvRef}
            className="sk-canvas"
            aria-label={`Aperçu édité de ${img.name}`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
          />
          {cropOverlay}
          {lineOverlay}
          {layerOverlay}
        </div>
      )}
    </div>
  )
}
