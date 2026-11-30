import { useEffect, useRef } from 'react'
import { DEFAULT_EDIT, DEFAULT_FILTERS, FRAME_PRESETS, type EditState, type FilterParams, type FrameParams } from '../logic'
import { loadBitmap, renderEdit } from '../render'
import type { SkImage } from '../store'

interface Props {
  img: SkImage
  src: Blob
  st: EditState
  apply: (next: EditState) => void
}

function PresetThumb({ src, frame, filter }: { src: Blob; frame: FrameParams; filter?: FilterParams }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let dead = false
    const base: EditState = {
      ...DEFAULT_EDIT,
      filter: filter ? { ...filter } : { ...DEFAULT_FILTERS },
      frame: { ...frame },
      layers: [],
      grain: null
    }
    void loadBitmap(src)
      .then((bmp) => {
        if (dead) return
        const cv = ref.current
        if (!cv) return
        const off = renderEdit(bmp, base, 96)
        cv.width = off.width
        cv.height = off.height
        const ctx = cv.getContext('2d')
        if (ctx) ctx.drawImage(off, 0, 0)
      })
      .catch(() => undefined)
    return () => {
      dead = true
    }
  }, [src, frame, filter])
  return <canvas ref={ref} className="sk-frame-thumb" aria-hidden />
}

const TOGGLES: { key: keyof FrameParams; label: string }[] = [
  { key: 'border', label: 'Filet' },
  { key: 'vignette', label: 'Vignette' },
  { key: 'mat', label: 'Passe-partout' },
  { key: 'rounded', label: 'Coins arrondis' },
  { key: 'letterbox', label: 'Cinémascope' }
]

export default function CadresPanel({ img, src, st, apply }: Props): JSX.Element {
  const setF = (o: Partial<FrameParams>): void => apply({ ...st, frame: { ...st.frame, ...o } })

  return (
    <div className="sk-panel-col">
      <div className="sk-panel">
        <p className="sk-hint">
          <b>Filet</b> = ligne <b>SUR</b> l'image · <b>Passe-partout</b> = marge <b>AUTOUR</b> de l'image. Chaque vignette montre le
          rendu réel sur la photo courante.
        </p>
        <div className="sk-preset-grid">
          {FRAME_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`sk-preset-btn${JSON.stringify(st.frame) === JSON.stringify(p.frame) ? ' active' : ''}`}
              aria-label={`Cadre ${p.label}`}
              aria-pressed={JSON.stringify(st.frame) === JSON.stringify(p.frame)}
              onClick={() => apply({ ...st, frame: { ...p.frame }, filter: p.filter ? { ...p.filter } : st.filter })}
            >
              <PresetThumb src={src} frame={p.frame} filter={p.filter} />
              <span aria-hidden>{p.icon}</span> {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="sk-panel">
        <h4 className="sk-h3">Réglages fins</h4>
        <div className="sk-chip-row sk-chip-wrap">
          {TOGGLES.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`sk-chip-btn${st.frame[t.key] ? ' active' : ''}`}
              aria-label={`Activer ${t.label.toLowerCase()}`}
              aria-pressed={Boolean(st.frame[t.key])}
              onClick={() => setF({ [t.key]: !st.frame[t.key] } as Partial<FrameParams>)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="sk-crop-nums">
          <label className="sk-field">
            Couleur du filet
            <input type="color" className="sk-input sk-color" aria-label="Couleur du filet" value={st.frame.borderColor} onChange={(e) => setF({ borderColor: e.target.value })} />
          </label>
          <label className="sk-field">
            Épaisseur du filet : {st.frame.borderWidth}
            <input type="range" min={0} max={40} value={st.frame.borderWidth} aria-label="Épaisseur du filet" onChange={(e) => setF({ borderWidth: Number(e.target.value) })} />
          </label>
          <label className="sk-field">
            Rayon des coins : {st.frame.radius}
            <input type="range" min={0} max={200} value={st.frame.radius} aria-label="Rayon des coins" onChange={(e) => setF({ radius: Number(e.target.value) })} />
          </label>
          <label className="sk-field">
            Intensité de la vignette : {st.frame.vig}
            <input type="range" min={0} max={1} step={0.05} value={st.frame.vig} aria-label="Intensité de la vignette" onChange={(e) => setF({ vig: Number(e.target.value) })} />
          </label>
          <label className="sk-field">
            Couleur du passe-partout
            <input type="color" className="sk-input sk-color" aria-label="Couleur du passe-partout" value={st.frame.matColor} onChange={(e) => setF({ matColor: e.target.value })} />
          </label>
          <label className="sk-field">
            Taille du passe-partout : {st.frame.matSize}
            <input type="range" min={0} max={120} value={st.frame.matSize} aria-label="Taille du passe-partout" onChange={(e) => setF({ matSize: Number(e.target.value) })} />
          </label>
        </div>
      </div>
    </div>
  )
}
