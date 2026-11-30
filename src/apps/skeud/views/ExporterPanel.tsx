import { useState } from 'react'
import { EXPORT_FORMATS, TEMPLATES, applyTemplate, type EditState, type ExpPref } from '../logic'
import { loadBitmap, paletteOf } from '../render'
import { uid, type SkImage } from '../store'

interface Props {
  img: SkImage
  src: Blob
  st: EditState
  apply: (next: EditState) => void
  exp: ExpPref
  setExp: (e: ExpPref) => void
  onExport: () => void
  onWebm: () => void
  onPickColor: (hex: string) => void
}

export default function ExporterPanel({ img, src, st, apply, exp, setExp, onExport, onWebm, onPickColor }: Props): JSX.Element {
  const [pal, setPal] = useState<string[]>([])

  return (
    <div className="sk-panel-col">
      <div className="sk-panel">
        <h4 className="sk-h3">Télécharger l'image éditée</h4>
        <div className="sk-crop-nums">
          <label className="sk-field">
            Format d'export
            <select
              className="sk-input"
              aria-label="Format d'export"
              value={exp.type}
              onChange={(e) => setExp({ ...exp, type: e.target.value })}
            >
              {EXPORT_FORMATS.map((f) => (
                <option key={f.type} value={f.type}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="sk-field">
            Qualité : {Math.round(exp.quality * 100)} %
            <input
              type="range"
              min={0.5}
              max={1}
              step={0.01}
              value={exp.quality}
              aria-label="Qualité de l'export"
              onChange={(e) => setExp({ ...exp, quality: Number(e.target.value) })}
            />
          </label>
        </div>
        <p className="sk-hint">Le format et la qualité choisis sont retenus d'une session à l'autre.</p>
        <div className="sk-chip-row">
          <button type="button" className="sk-chip-btn" aria-label="Télécharger l'image" onClick={onExport}>
            ⬇ Télécharger l'image
          </button>
          <button type="button" className="sk-chip-btn" aria-label="Exporter en WebM animé (3 secondes)" onClick={onWebm}>
            🎞 WebM animé (3 s)
          </button>
        </div>
      </div>

      <div className="sk-panel">
        <h4 className="sk-h3">Palette de l'image</h4>
        <div className="sk-chip-row">
          <button
            type="button"
            className="sk-chip-btn"
            aria-label="Extraire les 5 couleurs dominantes"
            onClick={() => {
              void loadBitmap(src)
                .then((b) => setPal(paletteOf(b, 5)))
                .catch(() => setPal([]))
            }}
          >
            🎨 Extraire les 5 couleurs dominantes
          </button>
        </div>
        {pal.length > 0 && (
          <div className="sk-chip-row sk-chip-wrap" aria-label="Couleurs dominantes">
            {pal.map((c) => (
              <button key={c} type="button" className="sk-pal-swatch" style={{ background: c }} aria-label={`Couleur dominante ${c}`} onClick={() => onPickColor(c)}>
                {c}
              </button>
            ))}
          </div>
        )}
        <p className="sk-hint">Clic sur une couleur = copie du code hex (et ajout au nuancier de l'onglet Ajuster).</p>
      </div>

      <div className="sk-panel">
        <h4 className="sk-h3">Templates 1 clic ({TEMPLATES.length}) — appliqués sur l'édition courante</h4>
        <div className="sk-preset-grid">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              className="sk-preset-btn"
              aria-label={`Template ${t.label}`}
              title={t.hint}
              onClick={() => apply(applyTemplate(st, img.w, img.h, t, uid()))}
            >
              <span aria-hidden>{t.icon}</span> {t.label}
            </button>
          ))}
        </div>
        <p className="sk-hint">Un template règle le recadrage au bon ratio, le cadre et la taille de sortie (ex. 1080 px). Modifiable ensuite comme toute édition.</p>
      </div>
    </div>
  )
}
