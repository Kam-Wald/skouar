import { useEffect, useMemo, useRef, useState } from 'react'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { EVERY_KINDS, MED_KINDS, SCHEDULE_KINDS, dayKey, fmtKg, groupByYear, nextOccurrence, relDate, upcoming } from '../logic'
import { del, put, uid, type SrAlert, type SrFile, type SrMedEvent, type SrSchedule, type SrTreatment } from '../store'
import { fileToDataUrlChecked } from '../media'
import type { SrData } from '../data'
import MedEventForm from '../parts/MedEventForm'

interface Props {
  data: SrData
  currentId: string | null
  reload: () => Promise<void>
  onSelect: (id: string) => void
  focusSignals?: boolean
  onFocusDone?: () => void
  onConsult: (animalId: string) => void
}

interface Undo {
  label: string
  restore: () => Promise<void>
}

const emptySched = (): { label: string; kind: string; every: SrSchedule['every']; nextAt: string } => ({ label: '', kind: 'vaccin', every: 'yearly', nextAt: dayKey() })
const emptyTr = (): { name: string; start: string; end: string; dosage: string; notes: string } => ({ name: '', start: dayKey(), end: '', dosage: '', notes: '' })
const emptyAl = (): { signal: string; delay: string; meaning: string } => ({ signal: '', delay: '', meaning: '' })

export default function SanteView({ data, currentId, reload, onSelect, focusSignals, onFocusDone, onConsult }: Props): JSX.Element {
  const now = Date.now()
  const animal = data.animals.find((a) => a.id === currentId) ?? data.animals[0] ?? null

  const [filter, setFilter] = useState<'all' | SrMedEvent['kind']>('all')
  const [evOpen, setEvOpen] = useState(false)
  const [evEdit, setEvEdit] = useState<SrMedEvent | null>(null)
  const [schedOpen, setSchedOpen] = useState(false)
  const [schedEdit, setSchedEdit] = useState<SrSchedule | null>(null)
  const [sf, setSf] = useState(emptySched())
  const [trOpen, setTrOpen] = useState(false)
  const [trEdit, setTrEdit] = useState<SrTreatment | null>(null)
  const [tf, setTf] = useState(emptyTr())
  const [alOpen, setAlOpen] = useState(false)
  const [alEdit, setAlEdit] = useState<SrAlert | null>(null)
  const [af, setAf] = useState(emptyAl())
  const [err, setErr] = useState('')
  const [showImg, setShowImg] = useState<string | null>(null)
  const [undo, setUndo] = useState<Undo | null>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useDismiss('srevent', evOpen, () => { setEvOpen(false); setEvEdit(null) })
  useDismiss('srsched', schedOpen, () => { setSchedOpen(false); setSchedEdit(null) })
  useDismiss('srtr', trOpen, () => { setTrOpen(false); setTrEdit(null) })
  useDismiss('sralert', alOpen, () => { setAlOpen(false); setAlEdit(null) })

  useEffect(() => {
    if (focusSignals) {
      const el = document.getElementById('sr-signaux')
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' })
      onFocusDone?.()
    }
  }, [focusSignals, onFocusDone])

  const myEvents = useMemo(
    () => (animal ? data.medEvents.filter((e) => e.animalId === animal.id).sort((a, b) => b.at - a.at) : []),
    [data.medEvents, animal]
  )
  const filtered = useMemo(() => (filter === 'all' ? myEvents : myEvents.filter((e) => e.kind === filter)), [myEvents, filter])
  const byYear = useMemo(() => groupByYear(filtered), [filtered])
  const mySchedules = useMemo(
    () => (animal ? data.schedules.filter((s) => s.animalId === animal.id).sort((a, b) => a.nextAt - b.nextAt) : []),
    [data.schedules, animal]
  )
  const dueSoon = useMemo(() => (animal ? upcoming(mySchedules, now, 15) : []), [mySchedules, now, animal])
  const myTreatments = useMemo(() => {
    if (!animal) return [] as SrTreatment[]
    const list = data.treatments.filter((t) => t.animalId === animal.id)
    return [...list.filter((t) => t.active), ...list.filter((t) => !t.active)]
  }, [data.treatments, animal])
  const filesOf = (evId: string): SrFile[] => data.files.filter((f) => f.medEventId === evId)

  const armUndo = (label: string, restore: () => Promise<void>): void => {
    if (undoTimer.current) clearTimeout(undoTimer.current)
    setUndo({ label, restore })
    undoTimer.current = setTimeout(() => setUndo(null), 8000)
  }

  const saveEvent = async (e: SrMedEvent, files: File[]): Promise<void> => {
    await put<SrMedEvent>('medEvents', e)
    for (const f of files) {
      try {
        const dataUrl = await fileToDataUrlChecked(f)
        await put<SrFile>('files', { id: uid(), animalId: e.animalId, medEventId: e.id, name: f.name, kind: f.type === 'application/pdf' ? 'pdf' : 'image', data: dataUrl, at: Date.now() })
      } catch (err2) {
        notify(`${f.name} ignoré : ${String(err2 instanceof Error ? err2.message : err2)}`)
      }
    }
    setEvOpen(false)
    setEvEdit(null)
    await reload()
    notify(evEdit ? 'Événement mis à jour ✏️' : `Événement ajouté 🩺${files.length ? ` + ${files.length} pièce(s)` : ''}`)
  }

  const removeEvent = async (e: SrMedEvent): Promise<void> => {
    const fs = filesOf(e.id)
    await del('medEvents', e.id)
    for (const f of fs) await del('files', f.id)
    const dateStr = new Date(e.at).toLocaleDateString('fr-FR')
    armUndo(`l’événement du ${dateStr}`, async () => {
      await put<SrMedEvent>('medEvents', e)
      for (const f of fs) await put<SrFile>('files', f)
    })
    await reload()
    notify('Événement supprimé')
  }

  const saveSchedule = async (): Promise<void> => {
    if (!animal) return
    const label = sf.label.trim()
    if (!label) {
      setErr('Le libellé est obligatoire')
      return
    }
    const nextAt = sf.nextAt ? new Date(`${sf.nextAt}T12:00:00`).getTime() : now
    await put<SrSchedule>('schedules', { id: schedEdit?.id ?? uid(), animalId: animal.id, label, every: sf.every, nextAt, kind: sf.kind })
    setSchedOpen(false)
    setSchedEdit(null)
    setSf(emptySched())
    setErr('')
    await reload()
    notify(`Rappel « ${label} » enregistré 📅`)
  }

  const doneSchedule = async (s: SrSchedule): Promise<void> => {
    await put<SrSchedule>('schedules', { ...s, nextAt: nextOccurrence(s.every, Math.max(s.nextAt, now)) })
    await reload()
    notify(`« ${s.label} » fait — occurrence suivante régénérée ✅`)
  }

  const removeSchedule = async (s: SrSchedule): Promise<void> => {
    await del('schedules', s.id)
    armUndo(`le rappel « ${s.label} »`, async () => {
      await put<SrSchedule>('schedules', s)
    })
    await reload()
    notify('Rappel supprimé')
  }

  const saveTreatment = async (): Promise<void> => {
    if (!animal) return
    const name = tf.name.trim()
    if (!name) {
      setErr('Le nom du traitement est obligatoire')
      return
    }
    const start = tf.start ? new Date(`${tf.start}T12:00:00`).getTime() : now
    const end = tf.end ? new Date(`${tf.end}T12:00:00`).getTime() : undefined
    await put<SrTreatment>('treatments', {
      id: trEdit?.id ?? uid(),
      animalId: animal.id,
      name,
      start,
      end,
      active: trEdit ? trEdit.active : true,
      dosage: tf.dosage.trim() || undefined,
      notes: tf.notes.trim() || undefined
    })
    setTrOpen(false)
    setTrEdit(null)
    setTf(emptyTr())
    setErr('')
    await reload()
    notify(`Traitement « ${name} » enregistré 💊`)
  }

  const finishTreatment = async (t: SrTreatment): Promise<void> => {
    await put<SrTreatment>('treatments', { ...t, active: false, end: t.end ?? now })
    await reload()
    notify(`« ${t.name} » marqué terminé ✔`)
  }

  const removeTreatment = async (t: SrTreatment): Promise<void> => {
    await del('treatments', t.id)
    armUndo(`le traitement « ${t.name} »`, async () => {
      await put<SrTreatment>('treatments', t)
    })
    await reload()
    notify('Traitement supprimé')
  }

  const saveAlert = async (): Promise<void> => {
    const signal = af.signal.trim()
    if (!signal) {
      setErr('Le signal est obligatoire')
      return
    }
    await put<SrAlert>('alerts', { id: alEdit?.id ?? uid(), scope: 'global', signal, delay: af.delay.trim(), meaning: af.meaning.trim() })
    setAlOpen(false)
    setAlEdit(null)
    setAf(emptyAl())
    setErr('')
    await reload()
    notify('Signal enregistré 🚨')
  }

  const removeAlert = async (a: SrAlert): Promise<void> => {
    await del('alerts', a.id)
    armUndo(`le signal « ${a.signal} »`, async () => {
      await put<SrAlert>('alerts', a)
    })
    await reload()
    notify('Signal supprimé')
  }

  const removeFile = async (f: SrFile): Promise<void> => {
    await del('files', f.id)
    armUndo(`la pièce jointe « ${f.name} »`, async () => {
      await put<SrFile>('files', f)
    })
    await reload()
    notify('Pièce jointe supprimée')
  }

  const doUndo = async (): Promise<void> => {
    if (!undo) return
    await undo.restore()
    setUndo(null)
    if (undoTimer.current) clearTimeout(undoTimer.current)
    await reload()
    notify('Suppression annulée ↩')
  }

  const kindLabel = (k: string): string => MED_KINDS.find((m) => m.id === k)?.label ?? k
  const everyLabel = (e: string): string => EVERY_KINDS.find((x) => x.id === e)?.label ?? e

  return (
    <div className="sr-view">
      <header className="sr-view-head">
        <h1 className="sr-view-title">
          <span aria-hidden>🩺</span> Santé
        </h1>
        <p className="sr-view-sub">Historique médical, vaccins & rappels, traitements en cours et signaux « quand appeler le soigneur ».</p>
      </header>

      {data.animals.length === 0 ? (
        <div className="sr-empty">
          <p className="sr-empty-big" aria-hidden>🩺</p>
          <p>Crée d’abord un compagnon dans la vue Animaux.</p>
        </div>
      ) : (
        <>
          <div className="sr-chips" role="group" aria-label="Compagnon">
            {data.animals.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`sr-chip${animal?.id === a.id ? ' active' : ''}`}
                aria-label={`Santé de ${a.name}`}
                aria-pressed={animal?.id === a.id}
                onClick={() => onSelect(a.id)}
              >
                {a.name}
              </button>
            ))}
          </div>

          {undo && (
            <div className="sr-banner amber sr-undo" role="status">
              {undo.label} supprimé(e)
              <button type="button" className="sr-btn" aria-label="Annuler la suppression" onClick={() => void doUndo()}>
                Annuler
              </button>
            </div>
          )}
          {dueSoon.map((s) => (
            <div key={s.id} className="sr-banner amber">
              📅 <b>{s.label}</b> — {animal?.name} — dans {s.inDays} j ({relDate(s.nextAt, now)})
            </div>
          ))}

          <section className="sr-card" aria-label="Historique médical">
            <h2 className="sr-h2">🩺 Historique médical{animal ? ` — ${animal.name}` : ''}</h2>
            <div className="sr-periods" role="group" aria-label="Filtrer par type">
              <button type="button" className={`sr-btn sr-mini${filter === 'all' ? ' active' : ''}`} aria-label="Filtrer : tous les événements" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                Tous
              </button>
              {MED_KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  className={`sr-btn sr-mini${filter === k.id ? ' active' : ''}`}
                  aria-label={`Filtrer : ${k.label}`}
                  aria-pressed={filter === k.id}
                  onClick={() => setFilter(k.id as SrMedEvent['kind'])}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <button type="button" className="sr-btn primary" aria-label="Nouvel événement médical" onClick={() => { setEvEdit(null); setEvOpen(true) }}>
              + Nouvel événement
            </button>
            {animal && (
              <button type="button" className="sr-btn" aria-label={`Préparer la consultation pour ${animal.name}`} onClick={() => onConsult(animal.id)}>
                Consultation ⭐
              </button>
            )}
            {byYear.length === 0 && <p className="sr-hint">Aucun événement{filter !== 'all' ? ` de type « ${kindLabel(filter)} »` : ''}.</p>}
            {byYear.map((g) => (
              <div key={g.year} className="sr-year">
                <h3 className="sr-h3">{g.year}</h3>
                {g.items.map((e) => {
                  const dateStr = new Date(e.at).toLocaleDateString('fr-FR')
                  const fs = filesOf(e.id)
                  return (
                    <article key={e.id} className="sr-card sr-event">
                      <header className="sr-event-head">
                        <strong>{e.motive || kindLabel(e.kind)}</strong>
                        <span className="sr-chip-kind">{kindLabel(e.kind)}</span>
                        <span className="sr-hint">{dateStr} · {relDate(e.at, now)}</span>
                      </header>
                      {e.clinic && <p className="sr-event-line">🏥 {e.clinic}</p>}
                      {e.result && <p className="sr-event-line">🔍 {e.result}</p>}
                      {e.prescription && <p className="sr-event-line">📜 {e.prescription}</p>}
                      {e.weightMeasured !== undefined && <p className="sr-event-line">⚖️ {fmtKg(e.weightMeasured)} au cabinet</p>}
                      {e.nextAppt && <p className="sr-event-line">📅 Prochain RDV : {new Date(e.nextAppt).toLocaleDateString('fr-FR')} ({relDate(e.nextAppt, now)})</p>}
                      {fs.length > 0 && (
                        <ul className="sr-list">
                          {fs.map((f) => (
                            <li key={f.id} className="sr-measure-line">
                              <span>
                                {f.kind === 'pdf' ? '📕' : '🖼'} <a href={f.data} download={f.name} aria-label={`Télécharger ${f.name}`}>{f.name}</a>
                                {f.kind === 'image' && (
                                  <button type="button" className="sr-btn sr-mini" aria-label={`Voir l’image ${f.name}`} onClick={() => setShowImg(showImg === f.id ? null : f.id)}>
                                    {showImg === f.id ? 'Masquer' : 'Voir'}
                                  </button>
                                )}
                              </span>
                              <button type="button" className="sr-btn sr-mini sr-link-del" aria-label={`Supprimer la pièce jointe ${f.name}`} onClick={() => void removeFile(f)}>
                                🗑
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {showImg && fs.some((f) => f.id === showImg && f.kind === 'image') && (
                        <img src={fs.find((f) => f.id === showImg)!.data} alt="" className="sr-event-img" />
                      )}
                      <div className="sr-pop-actions">
                        <button type="button" className="sr-btn sr-mini" aria-label={`Éditer l’événement ${e.motive ?? kindLabel(e.kind)} du ${dateStr}`} onClick={() => { setEvEdit(e); setEvOpen(true) }}>
                          ✏️ Éditer
                        </button>
                        <button type="button" className="sr-btn sr-mini danger" aria-label={`Supprimer l’événement ${e.motive ?? kindLabel(e.kind)} du ${dateStr}`} onClick={() => void removeEvent(e)}>
                          🗑 Supprimer
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            ))}
          </section>

          <div className="sr-grid2">
            <section className="sr-card" aria-label="Vaccins et rappels récurrents">
              <h2 className="sr-h2">📅 Vaccins & rappels{animal ? ` — ${animal.name}` : ''}</h2>
              {mySchedules.length === 0 && <p className="sr-hint">Aucun rappel récurrent.</p>}
              <ul className="sr-list">
                {mySchedules.map((s) => {
                  const inDays = Math.max(0, Math.round((s.nextAt - now) / 86400000))
                  return (
                    <li key={s.id} className="sr-measure-line sr-sched">
                      <span>
                        <strong>{s.label}</strong> <span className="sr-hint">· {s.kind} · {everyLabel(s.every)}</span>
                        <br />
                        <span className="sr-hint">prochaine occurrence : {new Date(s.nextAt).toLocaleDateString('fr-FR')} ({relDate(s.nextAt, now)}{inDays ? `, dans ${inDays} j` : ''})</span>
                      </span>
                      <span className="sr-sched-actions">
                        <button type="button" className="sr-btn sr-mini" aria-label={`Marquer fait : ${s.label}`} onClick={() => void doneSchedule(s)}>
                          ✅ Fait
                        </button>
                        <button
                          type="button"
                          className="sr-btn sr-mini"
                          aria-label={`Éditer le rappel ${s.label}`}
                          onClick={() => {
                            setSchedEdit(s)
                            setSf({ label: s.label, kind: s.kind, every: s.every, nextAt: dayKey(new Date(s.nextAt)) })
                            setSchedOpen(true)
                          }}
                        >
                          ✏️
                        </button>
                        <button type="button" className="sr-btn sr-mini" aria-label={`Supprimer le rappel ${s.label}`} onClick={() => void removeSchedule(s)}>
                          🗑
                        </button>
                      </span>
                    </li>
                  )
                })}
              </ul>
              <button type="button" className="sr-btn" aria-label="Nouveau rappel récurrent" onClick={() => { setSchedEdit(null); setSf(emptySched()); setSchedOpen(true) }}>
                + Nouveau rappel
              </button>
            </section>

            <section className="sr-card" aria-label="Traitements">
              <h2 className="sr-h2">💊 Traitements{animal ? ` — ${animal.name}` : ''}</h2>
              {myTreatments.length === 0 && <p className="sr-hint">Aucun traitement.</p>}
              <ul className="sr-list">
                {myTreatments.map((t) => (
                  <li key={t.id} className="sr-measure-line sr-sched">
                    <span>
                      <strong>{t.name}</strong> {t.active ? <span className="sr-badge-ok">en cours</span> : <span className="sr-hint">terminé</span>}
                      {t.dosage && <span className="sr-hint"> · {t.dosage}</span>}
                      <br />
                      <span className="sr-hint">
                        du {new Date(t.start).toLocaleDateString('fr-FR')}
                        {t.end ? ` au ${new Date(t.end).toLocaleDateString('fr-FR')}` : ''}
                        {t.notes ? ` · ${t.notes}` : ''}
                      </span>
                    </span>
                    <span className="sr-sched-actions">
                      {t.active && (
                        <button type="button" className="sr-btn sr-mini" aria-label={`Marquer terminé : ${t.name}`} onClick={() => void finishTreatment(t)}>
                          ✔ Terminer
                        </button>
                      )}
                      <button
                        type="button"
                        className="sr-btn sr-mini"
                        aria-label={`Éditer le traitement ${t.name}`}
                        onClick={() => {
                          setTrEdit(t)
                          setTf({ name: t.name, start: dayKey(new Date(t.start)), end: t.end ? dayKey(new Date(t.end)) : '', dosage: t.dosage ?? '', notes: t.notes ?? '' })
                          setTrOpen(true)
                        }}
                      >
                        ✏️
                      </button>
                      <button type="button" className="sr-btn sr-mini" aria-label={`Supprimer le traitement ${t.name}`} onClick={() => void removeTreatment(t)}>
                        🗑
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
              <button type="button" className="sr-btn" aria-label="Nouveau traitement" onClick={() => { setTrEdit(null); setTf(emptyTr()); setTrOpen(true) }}>
                + Nouveau traitement
              </button>
            </section>
          </div>

          <section className="sr-card" id="sr-signaux" aria-label="Signaux d’alerte : quand appeler le soigneur">
            <h2 className="sr-h2">🚨 Quand appeler le soigneur ?</h2>
            <p className="sr-hint">L’appli signale, elle ne diagnostique pas — en cas de doute, appelez. Textes éditables, enregistrés localement.</p>
            <ul className="sr-list">
              {data.alerts.map((a) => (
                <li key={a.id} className="sr-sig">
                  <div>
                    <strong>{a.signal}</strong>
                    <p className="sr-sig-delay">⏱ {a.delay}</p>
                    <p className="sr-hint">{a.meaning}</p>
                  </div>
                  <span className="sr-sched-actions">
                    <button
                      type="button"
                      className="sr-btn sr-mini"
                      aria-label={`Éditer le signal ${a.signal}`}
                      onClick={() => {
                        setAlEdit(a)
                        setAf({ signal: a.signal, delay: a.delay, meaning: a.meaning })
                        setAlOpen(true)
                      }}
                    >
                      ✏️
                    </button>
                    <button type="button" className="sr-btn sr-mini" aria-label={`Supprimer le signal ${a.signal}`} onClick={() => void removeAlert(a)}>
                      🗑
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <button type="button" className="sr-btn" aria-label="Ajouter un signal d’alerte" onClick={() => { setAlEdit(null); setAf(emptyAl()); setAlOpen(true) }}>
              + Ajouter un signal
            </button>
          </section>
        </>
      )}

      {evOpen && animal && (
        <MedEventForm
          animalId={animal.id}
          initial={evEdit}
          onSave={(e, files) => void saveEvent(e, files)}
          onCancel={() => { setEvOpen(false); setEvEdit(null) }}
        />
      )}

      {schedOpen && animal && (
        <div className="sr-pop sr-form" data-pop="srsched" role="dialog" aria-label={schedEdit ? `Éditer le rappel ${schedEdit.label}` : 'Nouveau rappel récurrent'}>
          <h3 className="sr-pop-title">📅 {schedEdit ? `Éditer : ${schedEdit.label}` : 'Nouveau rappel récurrent'}</h3>
          <div className="sr-form-grid">
            <label className="sr-f-lbl sr-f-wide">
              Libellé *
              <input className="sr-input" aria-label="Libellé du rappel" autoFocus value={sf.label} onChange={(e) => setSf({ ...sf, label: e.target.value })} placeholder="ex. Vaccin annuel" />
            </label>
            <label className="sr-f-lbl">
              Catégorie
              <select className="sr-input" aria-label="Catégorie du rappel" value={sf.kind} onChange={(e) => setSf({ ...sf, kind: e.target.value })}>
                {SCHEDULE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label className="sr-f-lbl">
              Périodicité
              <select className="sr-input" aria-label="Périodicité du rappel" value={sf.every} onChange={(e) => setSf({ ...sf, every: e.target.value as SrSchedule['every'] })}>
                {EVERY_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="sr-f-lbl">
              Prochaine occurrence
              <input className="sr-input" aria-label="Prochaine occurrence (date)" type="date" value={sf.nextAt} onChange={(e) => setSf({ ...sf, nextAt: e.target.value })} />
            </label>
          </div>
          {err && <p className="sr-err">{err}</p>}
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label={schedEdit ? 'Enregistrer le rappel' : 'Créer le rappel'} onClick={() => void saveSchedule()}>
              {schedEdit ? 'Enregistrer' : 'Créer'}
            </button>
            <button type="button" className="sr-btn" onClick={() => { setSchedOpen(false); setSchedEdit(null) }}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {trOpen && animal && (
        <div className="sr-pop sr-form" data-pop="srtr" role="dialog" aria-label={trEdit ? `Éditer le traitement ${trEdit.name}` : 'Nouveau traitement'}>
          <h3 className="sr-pop-title">💊 {trEdit ? `Éditer : ${trEdit.name}` : 'Nouveau traitement'}</h3>
          <p className="sr-hint">Aucun rappel de prise : Suricate ne garantit rien si l’appli est fermée (§16.7).</p>
          <div className="sr-form-grid">
            <label className="sr-f-lbl">
              Nom *
              <input className="sr-input" aria-label="Nom du traitement" autoFocus value={tf.name} onChange={(e) => setTf({ ...tf, name: e.target.value })} placeholder="ex. Vermifuge" />
            </label>
            <label className="sr-f-lbl">
              Début
              <input className="sr-input" aria-label="Date de début du traitement" type="date" value={tf.start} onChange={(e) => setTf({ ...tf, start: e.target.value })} />
            </label>
            <label className="sr-f-lbl">
              Fin (si terminé)
              <input className="sr-input" aria-label="Date de fin du traitement" type="date" value={tf.end} onChange={(e) => setTf({ ...tf, end: e.target.value })} />
            </label>
            <label className="sr-f-lbl">
              Posologie
              <input className="sr-input" aria-label="Posologie du traitement" value={tf.dosage} onChange={(e) => setTf({ ...tf, dosage: e.target.value })} placeholder="ex. 1 comprimé / jour" />
            </label>
            <label className="sr-f-lbl sr-f-wide">
              Notes
              <input className="sr-input" aria-label="Notes du traitement" value={tf.notes} onChange={(e) => setTf({ ...tf, notes: e.target.value })} />
            </label>
          </div>
          {err && <p className="sr-err">{err}</p>}
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label={trEdit ? 'Enregistrer le traitement' : 'Créer le traitement'} onClick={() => void saveTreatment()}>
              {trEdit ? 'Enregistrer' : 'Créer'}
            </button>
            <button type="button" className="sr-btn" onClick={() => { setTrOpen(false); setTrEdit(null) }}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {alOpen && (
        <div className="sr-pop sr-form" data-pop="sralert" role="dialog" aria-label={alEdit ? `Éditer le signal ${alEdit.signal}` : 'Nouveau signal d’alerte'}>
          <h3 className="sr-pop-title">🚨 {alEdit ? `Éditer : ${alEdit.signal}` : 'Nouveau signal d’alerte'}</h3>
          <div className="sr-form-grid">
            <label className="sr-f-lbl sr-f-wide">
              Signal *
              <input className="sr-input" aria-label="Texte du signal" autoFocus value={af.signal} onChange={(e) => setAf({ ...af, signal: e.target.value })} placeholder="ex. Perte de poids brutale" />
            </label>
            <label className="sr-f-lbl sr-f-wide">
              Délai d’action
              <input className="sr-input" aria-label="Délai d’action" value={af.delay} onChange={(e) => setAf({ ...af, delay: e.target.value })} placeholder="ex. Appeler le vétérinaire aujourd’hui" />
            </label>
            <label className="sr-f-lbl sr-f-wide">
              Signification
              <input className="sr-input" aria-label="Signification du signal" value={af.meaning} onChange={(e) => setAf({ ...af, meaning: e.target.value })} />
            </label>
          </div>
          {err && <p className="sr-err">{err}</p>}
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label={alEdit ? 'Enregistrer le signal' : 'Créer le signal'} onClick={() => void saveAlert()}>
              {alEdit ? 'Enregistrer' : 'Créer'}
            </button>
            <button type="button" className="sr-btn" onClick={() => { setAlOpen(false); setAlEdit(null) }}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
