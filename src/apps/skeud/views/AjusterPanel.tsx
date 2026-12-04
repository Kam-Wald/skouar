import { useState } from 'react'
import { ASPECT_PRESETS, SOCIAL_PRESETS, outDims, type EditState } from '../logic'
import type { SkImage } from '../store'
import type { StageMode } from './CanvasStage'

interface Props {
  img: SkImage
  st: EditState
  apply: (next: EditState) => void
  mode: StageMode
  setMode: (m: StageMode) => void
  compare: boolean
  setCompare: (b: boolean) => void
  tol: number
  setTol: (n: number) => void
  colors: string[]
  onCopyColor: (hex: string) => void
}

const MODES: { id: StageMode; label: string; icon: string }[] = [
  { id: 'crop', label: 'Recadrer', icon: '✂' },
  { id: 'line', label: 'Redresser (ligne)', icon: '📏' },
  { id: 'magic', label: 'Gomme magique', icon: '🪄' },
  { id: 'pipette', label: 'Pipette', icon: '💉' }
]

export default function AjusterPanel({ img, st, apply, mode, setMode, compare, setCompare, tol, setTol, colors, onCopyColor }: Props): JSX.Element {
  const d = outDims(img.w, img.h, st)
  const crop = st.crop ?? { x: 0, y: 0, w: img.w, h: img.h }
  const ratio = img.w / img.h
  const [locked, setLocked] = useState(true)

  return (
    <div className="sk-panel-col">
      <h3 className="sk-h3">Outils sur l’image</h3>
      <div className="sk-chip-row" role="group" aria-label="Outils d'ajustement">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`sk-chip-btn${mode === m.id ? ' active' : ''}`}
            aria-label={`Outil ${m.label}`}
            aria-pressed={mode === m.id}
            onClick={() => setMode(mode === m.id ? 'none' : m.id)}
          >
            <span aria-hidden>{m.icon}</span> {m.label}
          </button>
        ))}
        <button type="button" className={`sk-chip-btn${compare ? ' active' : ''}`} aria-label="Comparer avant/après" aria-pressed={compare} onClick={() => setCompare(!compare)}>
          <span aria-hidden>⟷</span> Avant/après
        </button>
      </div>

      {mode === 'crop' && (
        <div className="sk-panel">
          <p className="sk-hint">Glisse sur la photo pour recadrer (grille des tiers affichée), ou saisis les valeurs exactes.</p>
          <label className="sk-field">
            Ratio
            <select className="sk-input" aria-label="Ratio de recadrage" value="" onChange={() => undefined} disabled>
              <option value="">Libre (drag)</option>
            </select>
          </label>
          <div className="sk-chip-row">
            {[...ASPECT_PRESETS.map((a) => ({ label: a.label, v: a.v })), ...SOCIAL_PRESETS.map((s) => ({ label: s.label, v: s.ratio }))].map((p) => (
              <button
                key={p.label}
                type="button"
                className="sk-chip-btn"
                aria-label={`Ratio ${p.label}`}
                onClick={() => {
                  if (p.v === null) return
                  const r = p.v
                  const cw = crop.w
                  const ch = Math.round(cw / r)
                  apply({ ...st, crop: { x: crop.x, y: crop.y, w: cw, h: Math.min(ch, crop.y + crop.h - crop.y) } })
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="sk-crop-nums">
            {(['x', 'y', 'w', 'h'] as const).map((k) => (
              <label key={k} className="sk-field">
                {k}
                <input
                  className="sk-input sk-num"
                  aria-label={`Recadrage ${k === 'w' ? 'largeur' : k === 'h' ? 'hauteur' : k}`}
                  type="number"
                  min={0}
                  value={Math.round(crop[k])}
                  onChange={(e) => {
                    const v = Math.max(0, Number(e.target.value) || 0)
                    apply({ ...st, crop: { ...crop, [k]: k === 'w' || k === 'h' ? Math.max(8, v) : v } })
                  }}
                />
              </label>
            ))}
            <button type="button" className="sk-btn mini" aria-label="Annuler le recadrage" onClick={() => apply({ ...st, crop: null })}>
              Annuler le recadrage
            </button>
          </div>
        </div>
      )}

      {mode === 'line' && (
        <div className="sk-panel">
          <p className="sk-hint">Trace une ligne sur l’horizon (ou un bord droit) : l’image se redresse seule.</p>
        </div>
      )}

      {mode === 'magic' && (
        <div className="sk-panel">
          <p className="sk-hint">Clic sur un fond uni → les pixels de cette teinte deviennent transparents (sortie PNG). L’original reste intact.</p>
          <label className="sk-field">
            Tolérance : {tol} %
            <input type="range" min={1} max={100} value={tol} aria-label="Tolérance de la gomme magique" onChange={(e) => setTol(Number(e.target.value))} />
          </label>
        </div>
      )}

      {mode === 'pipette' && (
        <div className="sk-panel">
          <p className="sk-hint">Alt+clic (ou clic en mode pipette) sur l’image → le code couleur est copié.</p>
          {colors.length > 0 && (
            <div className="sk-palette" aria-label="Couleurs récentes">
              {colors.map((c) => (
                <button key={c} type="button" className="sk-pal-swatch" style={{ background: c }} aria-label={`Copier la couleur ${c}`} onClick={() => onCopyColor(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="sk-panel">
        <h3 className="sk-h3">Orientation</h3>
        <div className="sk-chip-row">
          <button type="button" className="sk-chip-btn" aria-label="Pivoter de 90 degrés" onClick={() => apply({ ...st, rot: ((st.rot + 90) % 360) as EditState['rot'] })}>
            ⟳ 90°
          </button>
          <button type="button" className={`sk-chip-btn${st.flipH ? ' active' : ''}`} aria-label="Miroir horizontal" aria-pressed={st.flipH} onClick={() => apply({ ...st, flipH: !st.flipH })}>
            ↔ Miroir H
          </button>
          <button type="button" className={`sk-chip-btn${st.flipV ? ' active' : ''}`} aria-label="Miroir vertical" aria-pressed={st.flipV} onClick={() => apply({ ...st, flipV: !st.flipV })}>
            ↕ Miroir V
          </button>
        </div>
        <label className="sk-field">
          Rotation libre : {st.fineRot}°
          <input
            type="range"
            min={-45}
            max={45}
            step={0.5}
            value={st.fineRot}
            aria-label="Rotation libre en degrés"
            onChange={(e) => apply({ ...st, fineRot: Number(e.target.value) })}
          />
        </label>
      </div>

      <div className="sk-panel">
        <h3 className="sk-h3">Dimensions</h3>
        <div className="sk-crop-nums">
          <label className="sk-field">
            Largeur (px)
            <input
              className="sk-input sk-num"
              aria-label="Largeur de sortie en pixels"
              type="number"
              min={1}
              value={st.size?.w ?? ''}
              placeholder={String(d.w)}
              onChange={(e) => {
                const w = Number(e.target.value)
                if (!w) {
                  apply({ ...st, size: null })
                  return
                }
                const h = locked ? Math.max(1, Math.round((w * img.h) / img.w)) : st.size?.h ?? Math.round((w * img.h) / img.w)
                apply({ ...st, size: { w, h } })
              }}
            />
          </label>
          <label className="sk-field">
            Hauteur (px)
            <input
              className="sk-input sk-num"
              aria-label="Hauteur de sortie en pixels"
              type="number"
              min={1}
              value={st.size?.h ?? ''}
              placeholder={String(d.h)}
              onChange={(e) => {
                const h = Number(e.target.value)
                if (!h) {
                  apply({ ...st, size: null })
                  return
                }
                const w = locked ? Math.max(1, Math.round((h * img.w) / img.h)) : st.size?.w ?? Math.round((h * img.w) / img.h)
                apply({ ...st, size: { w, h } })
              }}
            />
          </label>
          <button type="button" className={`sk-chip-btn${locked ? ' active' : ''}`} aria-label="Verrouiller le ratio" aria-pressed={locked} onClick={() => setLocked(!locked)}>
            {locked ? '🔒 ratio' : '🔓 ratio'}
          </button>
        </div>
        <p className="sk-hint">Dimensions de sortie : {d.w}×{d.h} px (ratio image : {ratio.toFixed(2)})</p>
      </div>
    </div>
  )
}

