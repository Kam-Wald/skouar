import { useEffect, useRef, useState } from 'react'
import { outDims, toImageRect, type EditState, type Rect } from '../logic'
import { fitScale, loadBitmap, renderEdit } from '../render'
import type { SkImage } from '../store'

export type StageMode = 'none' | 'crop' | 'line' | 'magic' | 'pipette'

export type StageAction =
  | { type: 'crop'; rect: Rect }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'magic'; x: number; y: number }
  | { type: 'pipette'; x: number; y: number }

interface Props {
  img: SkImage
  src: Blob
  orig: Blob
  st: EditState
  zoom: number | 'fit'
  mode: StageMode
  compare: boolean
  comparePos: number
  onAction: (a: StageAction) => void
  onZoom: (z: number | 'fit') => void
}

export default function CanvasStage({ img, src, orig, st, zoom, mode, compare, comparePos, onAction, onZoom }: Props): JSX.Element {
  const wrapRef = useRef<HTMLDivElement>(null)
  const cvRef = useRef<HTMLCanvasElement>(null)
  const cvOrigRef = useRef<HTMLCanvasElement>(null)
  const [disp, setDisp] = useState({ w: 0, h: 0, z: 1 })
  const [drag, setDrag] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const dragRef = useRef<{ x1: number; y1: number } | null>(null)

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
        const wrap = wrapRef.current
        const maxW = wrap && wrap.clientWidth > 0 ? wrap.clientWidth - 32 : 900
        const maxH = wrap && wrap.clientHeight > 0 ? wrap.clientHeight - 32 : 600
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
  }, [img, src, orig, st, zoom, compare])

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
    dragRef.current = { x1: p.x, y1: p.y }
    setDrag({ x1: p.x, y1: p.y, x2: p.x, y2: p.y })
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!dragRef.current || mode === 'none' || mode === 'magic' || mode === 'pipette') return
    const p = toImage(e)
    setDrag({ x1: dragRef.current.x1, y1: dragRef.current.y1, x2: p.x, y2: p.y })
  }

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>): void => {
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
        </div>
      )}
    </div>
  )
}
