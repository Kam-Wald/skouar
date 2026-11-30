import ColorSwatches from '../../../shared/ColorSwatches'
import { ficheTypeOf, FICHE_TYPES, type SkridDoc } from '../store'

const BIG_FIELDS = ['Notes', 'Histoire', 'Description', 'Texte', 'Résumé', 'Définition', 'Accroche', 'Conflit', 'Enjeu', 'Résolution possible', 'Exemples', 'Membres', 'Pouvoirs', 'Ambiance', 'But', 'Origine', 'Traits', 'Rôle', 'Source', 'Contexte', 'Relations']

export default function FicheForm({ doc, updateDoc }: { doc: SkridDoc; updateDoc: (id: string, patch: Partial<SkridDoc>) => void }): JSX.Element {
  const ft = ficheTypeOf(doc)
  return (
    <div className="skrid-fiche-form">
      <div className="skrid-fiche-top">
        <input
          className="skrid-doc-title-in"
          aria-label="Titre de la fiche"
          value={doc.title}
          onChange={(e) => updateDoc(doc.id, { title: e.target.value })}
        />
        <select className="skrid-select" aria-label="Type de fiche" value={doc.ficheType ?? 'perso'} onChange={(e) => updateDoc(doc.id, { ficheType: e.target.value, fields: {} })}>
          {FICHE_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.icon} {t.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`skrid-mini${doc.pinned ? ' active' : ''}`}
          aria-label={doc.pinned ? 'Retirer le mémo des épinglés' : 'Épingler'}
          title="Épingler 📌"
          onClick={() => updateDoc(doc.id, { pinned: !doc.pinned })}
        >
          📌
        </button>
        <label className="skrid-dot-btn" title="Couleur de la fiche">
          <span className="skrid-dot" style={{ background: doc.color ?? 'transparent', borderColor: doc.color ?? 'var(--muted)' }} aria-hidden />
          <ColorSwatches value={doc.color ?? '#e8b93e'} title="Couleur de la fiche" onChange={(c) => updateDoc(doc.id, { color: c })} />
        </label>
      </div>
      <p className="skrid-hint">
        {ft.icon} Fiche « {ft.label} » — ces champs uniquement (les fiches ne vont ni dans le plan, ni dans les stats, ni dans l’export PDF du livre).
      </p>
      {ft.fields.map((f) => {
        const big = BIG_FIELDS.includes(f)
        const val = doc.fields?.[f] ?? ''
        const set = (v: string): void => updateDoc(doc.id, { fields: { ...(doc.fields ?? {}), [f]: v } })
        return (
          <div className="skrid-fiche-row" key={f}>
            <label className="skrid-fiche-lbl" htmlFor={`fiche-${f}`}>
              {f}
            </label>
            {big ? (
              <textarea id={`fiche-${f}`} className="skrid-input skrid-fiche-ta" aria-label={`Champ ${f}`} rows={3} value={val} onChange={(e) => set(e.target.value)} />
            ) : (
              <input id={`fiche-${f}`} className="skrid-input" aria-label={`Champ ${f}`} value={val} onChange={(e) => set(e.target.value)} />
            )}
          </div>
        )
      })}
    </div>
  )
}
