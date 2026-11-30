import { useMemo, useRef, useState } from 'react'
import ChartView from '../../taol/parts/ChartView'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { ageOf, deltaPct, fmtKg, measureAlert, relDate, upcoming, weightTrend } from '../logic'
import { animalRowsSnapshot, deleteAnimalCascade, put, restoreAnimalCascade, type SrAnimal, type SrTreatment } from '../store'
import type { SrData } from '../data'
import AnimalForm from '../parts/AnimalForm'

interface Props {
  data: SrData
  currentId: string | null
  reload: () => Promise<void>
  onSelect: (id: string | null) => void
  onGoSuivi: () => void
  onNote: () => void
}

export default function AnimauxView({ data, currentId, reload, onSelect, onGoSuivi, onNote }: Props): JSX.Element {
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<SrAnimal | null>(null)
  const [delUndo, setDelUndo] = useState<{ name: string; animal: SrAnimal; rows: Awaited<ReturnType<typeof animalRowsSnapshot>> } | null>(null)
  const delTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useDismiss('sranimal', formOpen, () => {
    setFormOpen(false)
    setEditing(null)
  })

  const animal = data.animals.find((a) => a.id === currentId) ?? null

  const saveAnimal = async (a: SrAnimal): Promise<void> => {
    await put<SrAnimal>('animals', a)
    setFormOpen(false)
    setEditing(null)
    await reload()
    onSelect(a.id)
    notify(editing ? `${a.name} mis à jour ✏️` : `${a.name} créé 🐾`)
  }

  const removeAnimal = async (a: SrAnimal): Promise<void> => {
    const rows = await animalRowsSnapshot(a.id)
    await deleteAnimalCascade(a.id)
    if (currentId === a.id) onSelect(null)
    await reload()
    setDelUndo({ name: a.name, animal: a, rows })
    if (delTimer.current) clearTimeout(delTimer.current)
    delTimer.current = setTimeout(() => setDelUndo(null), 8000)
    notify(`${a.name} supprimé 🗑`)
  }

  const undoDelete = async (): Promise<void> => {
    if (!delUndo) return
    await restoreAnimalCascade(delUndo.animal, delUndo.rows)
    setDelUndo(null)
    if (delTimer.current) clearTimeout(delTimer.current)
    await reload()
    notify(`${delUndo.name} restauré ↩`)
  }

  if (animal) {
    const pts = data.measures
      .filter((m) => m.animalId === animal.id && m.kind === 'poids')
      .sort((a, b) => a.at - b.at)
      .map((m) => ({ at: m.at, value: m.value }))
    const last = pts[pts.length - 1]
    const prev = pts.length > 1 ? pts[pts.length - 2] : undefined
    const al = last && animal.refWeight ? measureAlert(last.value, animal.refWeight, animal.alertConfig, prev, pts) : null
    const trend = weightTrend(pts, 30)
    const chartData = {
      labels: pts.map((p) => new Date(p.at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })),
      series: [{ name: 'poids (kg)', values: pts.map((p) => p.value) }]
    }
    const myMeasures = data.measures.filter((m) => m.animalId === animal.id).sort((a, b) => b.at - a.at).slice(0, 5)
    const myChecks = data.checks.filter((c) => c.animalId === animal.id).sort((a, b) => (a.day < b.day ? 1 : -1))[0]
    const myEvents = [
      ...data.journals.filter((j) => j.animalId === animal.id).map((j) => ({ at: j.at, label: `📝 ${j.text.slice(0, 50)}` })),
      ...data.medEvents.filter((e) => e.animalId === animal.id).map((e) => ({ at: e.at, label: `🩺 ${e.motive || e.kind}` }))
    ].sort((a, b) => b.at - a.at).slice(0, 5)
    const myTreatments = data.treatments.filter((t) => t.animalId === animal.id && t.active)
    const nextDue = upcoming(data.schedules.filter((s) => s.animalId === animal.id), Date.now(), 15)[0]
    const myItems = data.checkItems.filter((i) => i.animalId === null || i.animalId === animal.id)

    return (
      <div className="sr-view">
        <header className="sr-view-head sr-fiche-head">
          <button type="button" className="sr-btn" aria-label="Retour à la liste des animaux" onClick={() => onSelect(null)}>
            ← Tous les animaux
          </button>
          <h1 className="sr-view-title">
            {animal.photo ? <img src={animal.photo} alt="" className="sr-fiche-ph" /> : <span aria-hidden>🐾</span>} {animal.name}
            {al && <span className="sr-badge-red" aria-label={`alerte perte de poids ${al.kind}`}>⚠ perte {Math.round(al.pct)} %</span>}
          </h1>
          <p className="sr-view-sub">
            {animal.species}
            {animal.breed ? ` · ${animal.breed}` : ''}
            {animal.birth ? ` · ${ageOf(animal.birth)}` : ''}
            {animal.refWeight ? ` · poids de réf. ${fmtKg(animal.refWeight)}` : ''}
          </p>
          {animal.summary && <p className="sr-view-sub">💬 {animal.summary}</p>}
          <div className="sr-fiche-actions">
            <button type="button" className="sr-btn primary" aria-label={`Peser ${animal.name}`} onClick={onGoSuivi}>
              ⚖️ Peser
            </button>
            <button type="button" className="sr-btn" aria-label={`Note rapide pour ${animal.name}`} onClick={onNote}>
              📝 Note (N)
            </button>
            <button type="button" className="sr-btn" aria-label={`Éditer ${animal.name}`} onClick={() => { setEditing(animal); setFormOpen(true) }}>
              ✏️ Éditer
            </button>
            <button type="button" className="sr-btn danger" aria-label={`Supprimer ${animal.name}`} onClick={() => void removeAnimal(animal)}>
              🗑 Supprimer
            </button>
            <button type="button" className="sr-btn" aria-label={`Préparer la consultation pour ${animal.name}`} onClick={() => notify('Export consultation : sous-partie SU6 ⭐')}>
              🩺 Consultation ⭐
            </button>
          </div>
        </header>

        {delUndo && (
          <div className="sr-banner amber" role="status">
            {delUndo.name} supprimé
            <button type="button" className="sr-btn" aria-label={`Annuler la suppression de ${delUndo.name}`} onClick={() => void undoDelete()}>
              Annuler
            </button>
          </div>
        )}

        <section className="sr-card" aria-label="Courbe de poids">
          <h2 className="sr-h2">⚖️ Poids</h2>
          {last && (
            <p className="sr-weight-line">
              Dernier poids : <strong className="sr-weight-big">{fmtKg(last.value)}</strong>
              <span className={`sr-trend sr-trend-${trend}`}>{trend === 'up' ? '↗' : trend === 'down' ? '↘' : '→'}</span>
              {animal.refWeight && <span className={`sr-card-delta${deltaPct(last.value, animal.refWeight) < 0 ? ' neg' : ''}`}>{deltaPct(last.value, animal.refWeight).toFixed(1).replace('.', ',')} % vs réf.</span>}
              {al && <span className="sr-badge-red">⚠ alerte {al.kind === 'sudden' ? 'brutale' : 'cumulée'} {Math.round(al.pct)} % — appeler le soigneur</span>}
            </p>
          )}
          {pts.length >= 2 ? (
            <ChartView data={chartData} type="line" title={`Poids de ${animal.name}`} w={640} h={260} />
          ) : (
            <p className="sr-hint">Encore {2 - pts.length} pesée(s) pour tracer la courbe.</p>
          )}
        </section>

        <div className="sr-grid2">
          <section className="sr-card" aria-label="Dernières mesures">
            <h2 className="sr-h2">Dernières mesures</h2>
            {myMeasures.length === 0 && <p className="sr-hint">Aucune mesure.</p>}
            <ul className="sr-list">
              {myMeasures.map((m) => (
                <li key={m.id}>
                  {m.kind} : <strong>{m.value}</strong> <span className="sr-hint">· {relDate(m.at)} {m.note ? `· ${m.note}` : ''}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="sr-card" aria-label="Dernière checklist">
            <h2 className="sr-h2">Dernière checklist</h2>
            {!myChecks && <p className="sr-hint">Pas encore de checklist.</p>}
            {myChecks && (
              <ul className="sr-list">
                {myItems.map((it) => (
                  <li key={it.id}>
                    {myChecks.results[it.id] ? '✅' : '⬜'} {it.label} {it.critical && <span aria-hidden>⚠</span>}
                  </li>
                ))}
                <li className="sr-hint">le {myChecks.day}</li>
              </ul>
            )}
          </section>

          <section className="sr-card" aria-label="Derniers événements">
            <h2 className="sr-h2">Derniers événements</h2>
            {myEvents.length === 0 && <p className="sr-hint">Aucun événement.</p>}
            <ul className="sr-list">
              {myEvents.map((e, i) => (
                <li key={i}>
                  {e.label} <span className="sr-hint">· {relDate(e.at)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="sr-card" aria-label="Traitements en cours et échéance">
            <h2 className="sr-h2">Traitements & échéance</h2>
            {myTreatments.length === 0 && <p className="sr-hint">Aucun traitement en cours.</p>}
            <ul className="sr-list">
              {myTreatments.map((t: SrTreatment) => (
                <li key={t.id}>
                  💊 {t.name} {t.dosage ? `· ${t.dosage}` : ''} <span className="sr-hint">(depuis le {new Date(t.start).toLocaleDateString('fr-FR')})</span>
                </li>
              ))}
            </ul>
            {nextDue ? (
              <p className="sr-hint">
                📅 Prochaine échéance : {nextDue.label} dans {nextDue.inDays} j
              </p>
            ) : (
              <p className="sr-hint">Aucune échéance prévue.</p>
            )}
          </section>
        </div>

        {formOpen && <AnimalForm initial={editing} onSave={(a) => void saveAnimal(a)} onCancel={() => { setFormOpen(false); setEditing(null) }} />}
      </div>
    )
  }

  return (
    <div className="sr-view">
      <header className="sr-view-head">
        <h1 className="sr-view-title">
          <span aria-hidden>🐾</span> Animaux
        </h1>
        <p className="sr-view-sub">Les fiches de tes compagnons — clic sur une carte pour ouvrir son portrait de santé.</p>
        <div className="sr-fiche-actions">
          <button type="button" className="sr-btn primary" aria-label="Nouveau compagnon" onClick={() => { setEditing(null); setFormOpen(true) }}>
            + Nouveau compagnon
          </button>
        </div>
      </header>
      {delUndo && (
        <div className="sr-banner amber" role="status">
          {delUndo.name} supprimé
          <button type="button" className="sr-btn" aria-label={`Annuler la suppression de ${delUndo.name}`} onClick={() => void undoDelete()}>
            Annuler
          </button>
        </div>
      )}
      {data.animals.length === 0 ? (
        <div className="sr-empty">
          <p className="sr-empty-big" aria-hidden>🐾</p>
          <p>Aucun compagnon pour l’instant. Crée le premier en moins d’une minute (nom, photo, espèce, poids de référence…).</p>
          <button type="button" className="sr-btn primary" aria-label="Créer le premier compagnon" onClick={() => { setEditing(null); setFormOpen(true) }}>
            + Créer un compagnon
          </button>
        </div>
      ) : (
        <section className="sr-cards" aria-label="Liste des compagnons">
          {data.animals.map((a) => {
            const pts = data.measures.filter((m) => m.animalId === a.id && m.kind === 'poids').sort((x, y) => x.at - y.at)
            const last = pts[pts.length - 1]
            const al = last && a.refWeight ? measureAlert(last.value, a.refWeight, a.alertConfig, pts.length > 1 ? pts[pts.length - 2] : undefined, pts.map((p) => ({ at: p.at, value: p.value }))) : null
            return (
              <button key={a.id} type="button" className="sr-card sr-animal-card" aria-label={`Fiche de ${a.name}`} onClick={() => onSelect(a.id)}>
                {a.photo ? <img src={a.photo} alt="" className="sr-card-ph" /> : <span className="sr-card-ph sr-card-ph-txt" aria-hidden>🐾</span>}
                <span className="sr-card-name">
                  {a.name}
                  {al && <span className="sr-badge-red" aria-label="alerte">⚠</span>}
                </span>
                <span className="sr-card-sub">
                  {a.species}
                  {a.birth ? ` · ${ageOf(a.birth)}` : ''}
                </span>
                <span className="sr-card-weight">{last ? fmtKg(last.value) : 'pas encore pesé'}</span>
                {a.refWeight && <span className="sr-card-sub">réf. {fmtKg(a.refWeight)}</span>}
              </button>
            )
          })}
        </section>
      )}
      {formOpen && <AnimalForm initial={editing} onSave={(a) => void saveAnimal(a)} onCancel={() => { setFormOpen(false); setEditing(null) }} />}
    </div>
  )
}

