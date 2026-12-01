import { useEffect, useState } from 'react'

interface Props {
  beforeUrl: string
  afterUrl: string
  beforeLabel: string
  afterLabel: string
  onClose: () => void
}

export default function Comparator({ beforeUrl, afterUrl, beforeLabel, afterLabel, onClose }: Props) {
  const [pos, setPos] = useState(50)
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') setPos((p) => Math.max(0, p - 4))
      if (e.key === 'ArrowRight') setPos((p) => Math.min(100, p + 4))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="tassou-modal" role="dialog" aria-modal="true" aria-label="Comparateur avant/après">
      <div className="tassou-modal-box tassou-comparator">
        <div className="tassou-modal-head">
          <strong>Comparateur avant / après</strong>
          <button type="button" className="tassou-btn ghost" onClick={onClose}>
            Fermer (Échap)
          </button>
        </div>
        <div className="tassou-comp-stage" style={{ transform: `scale(${zoom})` }}>
          <img src={beforeUrl} alt={beforeLabel} className="tassou-comp-img" draggable={false} />
          <div className="tassou-comp-after" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
            <img src={afterUrl} alt={afterLabel} className="tassou-comp-img" draggable={false} />
          </div>
          <span className="tassou-comp-tag left">{beforeLabel}</span>
          <span className="tassou-comp-tag right">{afterLabel}</span>
        </div>
        <div className="tassou-comp-controls">
          <label className="tassou-field check">
            <input
              type="range"
              min={0}
              max={100}
              value={pos}
              aria-label="Curseur de comparaison (flèches gauche/droite)"
              onChange={(e) => setPos(Number(e.target.value))}
            />
            <span>{pos}%</span>
          </label>
          <button type="button" className="tassou-btn ghost" onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}>
            −
          </button>
          <button type="button" className="tassou-btn ghost" onClick={() => setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100))}>
            +
          </button>
        </div>
      </div>
    </div>
  )
}
