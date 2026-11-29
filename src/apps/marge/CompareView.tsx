import { useRef, type RefObject } from 'react'
import DocPages from './DocPages'
import { useDocViewer, ZOOMS } from './viewer'
import type { MargeDoc } from './store'

interface Props {
  a: MargeDoc
  b: MargeDoc
  onClose: () => void
}

export default function CompareView({ a, b, onClose }: Props) {
  const va = useDocViewer(a)
  const vb = useDocViewer(b)
  const refA = useRef<HTMLDivElement>(null)
  const refB = useRef<HTMLDivElement>(null)
  const lock = useRef(false)

  const sync = (src: HTMLElement, dst: HTMLElement): void => {
    if (lock.current) return
    lock.current = true
    const max = src.scrollHeight - src.clientHeight
    const ratio = max > 0 ? src.scrollTop / max : 0
    dst.scrollTop = ratio * Math.max(0, dst.scrollHeight - dst.clientHeight)
    lock.current = false
  }

  return (
    <div className="marge-cmp-wrap">
      <div className="marge-cmp-head">
        <strong>⚖ Comparaison</strong>
        <span className="marge-cmp-title" title={a.title}>
          {a.title} — p.{va.page}/{va.numPages}
        </span>
        <span className="marge-muted">·</span>
        <span className="marge-cmp-title" title={b.title}>
          {b.title} — p.{vb.page}/{vb.numPages}
        </span>
        <select
          className="db-input marge-cmp-zoom"
          value={String(va.scale)}
          onChange={(e) => {
            const z = Number(e.target.value)
            va.zoomTo(z)
            vb.zoomTo(z)
          }}
          title="Zoom commun"
        >
          {ZOOMS.map((z) => (
            <option key={z} value={String(z)}>
              {Math.round(z * 100)} %
            </option>
          ))}
        </select>
        <button className="db-btn" onClick={onClose}>
          ✕ fermer
        </button>
      </div>
      <div className="marge-cmp">
        <div
          className="marge-cmp-side"
          ref={refA}
          onScroll={() => {
            if (refA.current && refB.current) sync(refA.current, refB.current)
          }}
        >
          <DocPages doc={a} v={va} mainRef={refA as unknown as RefObject<HTMLElement>} />
        </div>
        <div
          className="marge-cmp-side"
          ref={refB}
          onScroll={() => {
            if (refA.current && refB.current) sync(refB.current, refA.current)
          }}
        >
          <DocPages doc={b} v={vb} mainRef={refB as unknown as RefObject<HTMLElement>} />
        </div>
      </div>
    </div>
  )
}
