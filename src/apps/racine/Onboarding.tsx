import { House } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import TrackerIcon from './TrackerIcon'
import { DEFAULT_RACINE_SETTINGS, TRACKERS, TRACKER_LABELS } from './store'

interface Props {
  onDone: (trackers: Record<string, boolean>) => void
}

export default function Onboarding({ onDone }: Props): JSX.Element {
  const [sel, setSel] = useState<Record<string, boolean>>(() => ({ ...DEFAULT_RACINE_SETTINGS.trackers }))
  const any = TRACKERS.some((t) => sel[t] !== false)
  return (
    <section className="ra-onboard" aria-labelledby="ra-onboard-title">
      <h1 id="ra-onboard-title">Configurer Racine</h1>
      <p className="ra-muted">Choisis les suivis que tu veux afficher dans ton journal. Tu pourras les modifier dans Réglages.</p>
      <div className="ra-onboard-list">
        {TRACKERS.map((t) => (
            <label key={t} className="ra-onboard-item">
              <input
                type="checkbox"
                aria-label={`Suivi ${TRACKER_LABELS[t]}`}
                checked={sel[t] !== false}
                onChange={(e) => setSel({ ...sel, [t]: e.target.checked })}
              />
              <TrackerIcon tracker={t} />
              <span>{TRACKER_LABELS[t]}</span>
            </label>
        ))}
      </div>
      <div className="ra-onboard-actions">
        <Link to="/" className="db-btn"><House size={16} aria-hidden /> Retour au launcher</Link>
        <button type="button" className="db-btn primary" disabled={!any} onClick={() => onDone(sel)}>
          Commencer
        </button>
      </div>
    </section>
  )
}
