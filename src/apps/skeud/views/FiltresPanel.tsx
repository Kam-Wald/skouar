import { useState } from 'react'
import {
  DEFAULT_FILTERS,
  FILTER_PRESETS,
  FILTER_SLIDERS,
  GRAIN_PRESETS,
  addUserPreset,
  cssFilter,
  presetKey,
  type EditState,
  type UserPreset
} from '../logic'
import type { SkImage } from '../store'

interface Props {
  img: SkImage
  st: EditState
  apply: (next: EditState) => void
  onAuto: () => void
  presets: UserPreset[]
  onSavePresets: (p: UserPreset[]) => void
}

export default function FiltresPanel({ img, st, apply, onAuto, presets, onSavePresets }: Props): JSX.Element {
  const [open, setOpen] = useState(true)
  const [name, setName] = useState('')
  const activeGrain = st.grain ? GRAIN_PRESETS.find((g) => JSON.stringify(g.grain) === JSON.stringify(st.grain))?.id : null

  return (
    <div className="sk-panel-col">
      <div className="sk-chip-row">
        <button type="button" className="sk-chip-btn" aria-label="Amélioration automatique" onClick={onAuto}>
          ✨ Auto
        </button>
        <button
          type="button"
          className="sk-chip-btn"
          aria-label="Réinitialiser les filtres"
          onClick={() => apply({ ...st, filter: { ...DEFAULT_FILTERS }, grain: null })}
        >
          ↺ Réinitialiser
        </button>
        <button
          type="button"
          className={`sk-chip-btn${open ? ' active' : ''}`}
          aria-label="Réglages fins des filtres"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          🎚 Réglages fins
        </button>
      </div>

      {open && (
        <div className="sk-panel">
          {FILTER_SLIDERS.map((s) => (
            <label key={s.key} className="sk-field">
              {s.label} : {Math.round(st.filter[s.key] * 100) / 100}
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={st.filter[s.key]}
                aria-label={`Filtre ${s.label}`}
                onChange={(e) => apply({ ...st, filter: { ...st.filter, [s.key]: Number(e.target.value) } })}
              />
            </label>
          ))}
        </div>
      )}

      <div className="sk-panel">
        <h4 className="sk-h3">Presets ({FILTER_PRESETS.length}) — aperçu visuel sur chaque vignette</h4>
        <div className="sk-preset-grid">
          {FILTER_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className={`sk-preset-btn${presetKey(st.filter) === presetKey(p.filter) ? ' active' : ''}`}
              aria-label={`Preset ${p.label}`}
              aria-pressed={presetKey(st.filter) === presetKey(p.filter)}
              onClick={() => apply({ ...st, filter: { ...p.filter } })}
            >
              <span className="sk-thumb-prev" style={{ filter: cssFilter(p.filter) }} aria-hidden>
                {p.icon}
              </span>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="sk-panel">
        <h4 className="sk-h3">Grain & analog ({GRAIN_PRESETS.length}) — rendu procédural local</h4>
        <div className="sk-chip-row sk-chip-wrap">
          <button
            type="button"
            className={`sk-chip-btn${!st.grain ? ' active' : ''}`}
            aria-label="Grain Aucun"
            aria-pressed={!st.grain}
            onClick={() => apply({ ...st, grain: null })}
          >
            Aucun
          </button>
          {GRAIN_PRESETS.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`sk-chip-btn${activeGrain === g.id ? ' active' : ''}`}
              aria-label={`Grain ${g.label}`}
              aria-pressed={activeGrain === g.id}
              onClick={() => apply({ ...st, grain: { ...g.grain } })}
            >
              <span aria-hidden>{g.icon}</span> {g.label}
            </button>
          ))}
        </div>
      </div>

      <div className="sk-panel">
        <h4 className="sk-h3">Mes presets</h4>
        <div className="sk-chip-row">
          <input
            className="sk-input"
            aria-label="Nom du preset"
            placeholder="Nom du preset…"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="button"
            className="sk-chip-btn"
            aria-label="Sauvegarder le preset"
            disabled={!name.trim()}
            onClick={() => {
              const next = addUserPreset(presets, `p${Date.now()}`, name, st.filter)
              onSavePresets(next)
              setName('')
            }}
          >
            💾 Sauvegarder
          </button>
        </div>
        {presets.length > 0 && (
          <div className="sk-chip-row sk-chip-wrap">
            {presets.map((p) => (
              <span key={p.id} className="sk-chip-group">
                <button
                  type="button"
                  className="sk-chip-btn"
                  aria-label={`Mon preset ${p.label}`}
                  onClick={() => apply({ ...st, filter: { ...p.filter } })}
                >
                  {p.label}
                </button>
                <button
                  type="button"
                  className="sk-chip-btn danger"
                  aria-label={`Supprimer le preset ${p.label}`}
                  onClick={() => onSavePresets(presets.filter((x) => x.id !== p.id))}
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
