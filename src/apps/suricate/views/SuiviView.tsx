import { useMemo, useRef, useState } from 'react'
import ChartView from '../../taol/parts/ChartView'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import {
  DAY,
  PERIODS,
  criticalStreak,
  customKindAlert,
  dayKey,
  deltaPct,
  fmtKg,
  kindsOf,
  measureAlert,
  nextOccurrence,
  pointsInPeriod,
  relDate,
  signalForAlertKind,
  type WeightPoint
} from '../logic'
import { del, put, toggleCheckRow, uid, type SrCheckItem, type SrJournal, type SrMeasure } from '../store'
import type { SrData } from '../data'

interface Props {
  data: SrData
  currentId: string | null
  reload: () => Promise<void>
  onSelect: (id: string) => void
  onNewAnimal: () => void
  onGoView: (v: 'animaux' | 'sante') => void
}

interface LastAlert {
  animalName: string
  text: string
  signal: string
}

interface Undo {
  label: string
  restore: () => Promise<void>
}

export default function SuiviView({ data, currentId, reload, onSelect, onGoView, onNewAnimal }: Props): JSX.Element {
  const now = Date.now()
  const today = dayKey(new Date(now))
  const animal = data.animals.find((a) => a.id === currentId) ?? data.animals[0] ?? null

  const [kind, setKind] = useState('poids')
  const [periodId, setPeriodId] = useState('tout')
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [mDate, setMDate] = useState(dayKey())
  const [err, setErr] = useState('')
  const [lastAlert, setLastAlert] = useState<LastAlert | null>(null)
  const [kindOpen, setKindOpen] = useState(false)
  const [kName, setKName] = useState('')
  const [kUnit, setKUnit] = useState('')
  const [kRef, setKRef] = useState('')
  const [kAlert, setKAlert] = useState('')
  const [kErr, setKErr] = useState('')
  const [itemOpen, setItemOpen] = useState(false)
  const [iLabel, setILabel] = useState('')
  const [iCritical, setICritical] = useState(false)
  const [iScope, setIScope] = useState<'animal' | 'general'>('animal')
  const [iErr, setIErr] = useState('')
  const [jText, setJText] = useState('')
  const [jErr, setJErr] = useState('')
  const [undo, setUndo] = useState<Undo | null>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useDismiss('srkind', kindOpen, () => setKindOpen(false))
  useDismiss('sritem', itemOpen, () => setItemOpen(false))

  const myMeasures = useMemo(
    () => (animal ? data.measures.filter((m) => m.animalId === animal.id).sort((a, b) => a.at - b.at) : []),
    [data.measures, animal]
  )
  const kinds = useMemo(() => kindsOf(animal, myMeasures), [animal, myMeasures])
  const kindOpt = kinds.find((k) => k.kind === kind) ?? kinds[0]
  const ptsAll = useMemo(
    () => myMeasures.filter((m) => m.kind === kindOpt.kind).map((m) => ({ at: m.at, value: m.value })),
    [myMeasures, kindOpt.kind]
  )
  const periodPts = useMemo(() => pointsInPeriod(ptsAll, periodId, now), [ptsAll, periodId, now])
  const ref = kindOpt.kind === 'poids' ? animal?.refWeight : kindOpt.ref
  const unit = kindOpt.unit ?? (kindOpt.kind === 'poids' ? 'kg' : '')

  const items = useMemo(
    () => (animal ? data.checkItems.filter((i) => i.animalId === null || i.animalId === animal.id).sort((a, b) => a.order - b.order) : []),
    [data.checkItems, animal]
  )
  const todayCheck = animal ? data.checks.find((c) => c.animalId === animal.id && c.day === today) : undefined
  const history = useMemo(
    () => (animal ? data.checks.filter((c) => c.animalId === animal.id).sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 10) : []),
    [data.checks, animal]
  )
  const critBanners = useMemo(() => {
    if (!animal) return [] as { label: string; streak: number }[]
    const out: { label: string; streak: number }[] = []
    for (const it of items.filter((i) => i.critical)) {
      const relevant = data.checks.filter((c) => (it.animalId ? c.animalId === it.animalId : true))
      const s = criticalStreak(relevant, it.id, now)
      if (s >= 2) out.push({ label: it.label, streak: s })
    }
    return out
  }, [items, data.checks, now, animal])
  const myJournals = useMemo(
    () => (animal ? data.journals.filter((j) => j.animalId === animal.id).sort((a, b) => b.at - a.at).slice(0, 10) : []),
    [data.journals, animal]
  )

  const armUndo = (label: string, restore: () => Promise<void>): void => {
    if (undoTimer.current) clearTimeout(undoTimer.current)
    setUndo({ label, restore })
    undoTimer.current = setTimeout(() => setUndo(null), 8000)
  }

  const saveMeasure = async (): Promise<void> => {
    if (!animal) return
    const v = Number(value.trim().replace(',', '.'))
    if (!value.trim() || !Number.isFinite(v)) {
      setErr('Saisis une valeur numérique (ex. 4,6)')
      return
    }
    const at = mDate ? new Date(`${mDate}T12:00:00`).getTime() : now
    if (!Number.isFinite(at)) {
      setErr('Date invalide')
      return
    }
    setErr('')
    const m: SrMeasure = { id: uid(), animalId: animal.id, at, kind: kindOpt.kind, value: v, note: note.trim() || undefined }
    await put<SrMeasure>('measures', m)
    const all = [...ptsAll, { at, value: v }].sort((a, b) => a.at - b.at)
    const prev = all.length > 1 ? all[all.length - 2] : undefined
    let al = null
    if (kindOpt.kind === 'poids') {
      al = measureAlert(v, animal.refWeight, animal.alertConfig, prev, all)
      if (al) {
        const sig = signalForAlertKind(data.alerts, al.kind)
        setLastAlert({
          animalName: animal.name,
          text: `${animal.name} : perte de poids ${al.kind === 'sudden' ? 'brutale' : 'cumulée'} de ${Math.abs(Math.round(al.pct))} %`,
          signal: sig ? `${sig.signal} — ${sig.delay}` : 'Appeler le soigneur'
        })
      }
      const s = data.schedules.find((sc) => sc.animalId === animal.id && sc.kind === 'pesée' && sc.nextAt <= now + DAY)
      if (s) await put('schedules', { ...s, nextAt: nextOccurrence(s.every, Math.max(s.nextAt, now)) })
    } else if (kindOpt.ref && kindOpt.alertPct) {
      al = customKindAlert(v, { name: kindOpt.kind, ref: kindOpt.ref, alertPct: kindOpt.alertPct }, prev, all)
      if (al) {
        setLastAlert({
          animalName: animal.name,
          text: `${animal.name} : indicateur « ${kindOpt.kind} » hors seuil (${Math.abs(Math.round(al.pct))} % vs réf. ${kindOpt.ref})`,
          signal: 'Appeler le soigneur pour en parler'
        })
      }
    }
    setValue('')
    setNote('')
    await reload()
    notify(`Mesure enregistrée : ${kindOpt.kind} = ${String(v).replace('.', ',')}${unit ? ` ${unit}` : ''} ⚖️`)
  }

  const toggleItem = async (itemId: string, val: boolean): Promise<void> => {
    if (!animal) return
    await toggleCheckRow(todayCheck, animal.id, today, itemId, val)
    await reload()
  }

  const addItem = async (): Promise<void> => {
    if (!animal) return
    const label = iLabel.trim()
    if (!label) {
      setIErr('Le libellé est obligatoire')
      return
    }
    const order = data.checkItems.length ? Math.max(...data.checkItems.map((i) => i.order)) + 1 : 0
    const row: SrCheckItem = { id: uid(), animalId: iScope === 'animal' ? animal.id : null, label, critical: iCritical, order }
    await put<SrCheckItem>('checkItems', row)
    setItemOpen(false)
    setILabel('')
    setICritical(false)
    setIErr('')
    await reload()
    notify(`Point « ${label} » ajouté ✅`)
  }

  const removeItem = async (it: SrCheckItem): Promise<void> => {
    await del('checkItems', it.id)
    armUndo(`le point « ${it.label} »`, async () => {
      await put<SrCheckItem>('checkItems', it)
    })
    await reload()
    notify(`Point « ${it.label} » supprimé`)
  }

  const addKind = async (): Promise<void> => {
    if (!animal) return
    const name = kName.trim()
    if (!name) {
      setKErr('Le nom est obligatoire')
      return
    }
    if ((animal.customKinds ?? []).some((k) => k.name === name) || name === 'poids') {
      setKErr('Cet indicateur existe déjà')
      return
    }
    const refV = kRef.trim() ? Number(kRef.replace(',', '.')) : undefined
    const alV = kAlert.trim() ? Number(kAlert.replace(',', '.')) : undefined
    const ck = {
      name,
      unit: kUnit.trim() || undefined,
      ref: refV !== undefined && Number.isFinite(refV) ? refV : undefined,
      alertPct: alV !== undefined && Number.isFinite(alV) && alV > 0 ? alV : undefined
    }
    await put('animals', { ...animal, customKinds: [...(animal.customKinds ?? []), ck] })
    setKindOpen(false)
    setKName('')
    setKUnit('')
    setKRef('')
    setKAlert('')
    setKErr('')
    setKind(name)
    await reload()
    notify(`Indicateur « ${name} » créé 📊`)
  }

  const removeKind = async (name: string): Promise<void> => {
    if (!animal) return
    const ck = (animal.customKinds ?? []).find((k) => k.name === name)
    if (!ck) return
    const next = (animal.customKinds ?? []).filter((k) => k.name !== name)
    await put('animals', { ...animal, customKinds: next })
    if (kind === name) setKind('poids')
    armUndo(`l’indicateur « ${name} »`, async () => {
      await put('animals', { ...animal, customKinds: [...(animal.customKinds ?? []), ck] })
    })
    await reload()
    notify(`Indicateur « ${name} » supprimé`)
  }

  const addJournal = async (): Promise<void> => {
    if (!animal) return
    const text = jText.trim()
    if (!text) {
      setJErr('La note ne peut pas être vide')
      return
    }
    setJErr('')
    await put<SrJournal>('journals', { id: uid(), animalId: animal.id, at: Date.now(), text })
    setJText('')
    await reload()
    notify(`Note ajoutée au journal de ${animal.name} 📝`)
  }

  const removeJournal = async (j: SrJournal): Promise<void> => {
    await del('journals', j.id)
    armUndo('la note', async () => {
      await put<SrJournal>('journals', j)
    })
    await reload()
    notify('Note supprimée')
  }

  const removeMeasure = async (m: SrMeasure): Promise<void> => {
    await del('measures', m.id)
    armUndo(`la mesure « ${m.kind} ${m.value} »`, async () => {
      await put<SrMeasure>('measures', m)
    })
    await reload()
    notify('Mesure supprimée')
  }

  const doUndo = async (): Promise<void> => {
    if (!undo) return
    await undo.restore()
    setUndo(null)
    if (undoTimer.current) clearTimeout(undoTimer.current)
    await reload()
    notify('Suppression annulée ↩')
  }

  const chartData = {
    labels: periodPts.map((p) => new Date(p.at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })),
    series: [
      { name: kindOpt.label, values: periodPts.map((p) => p.value) },
      ...(ref ? [{ name: `réf. ${String(ref).replace('.', ',')}${unit ? ` ${unit}` : ''}`, values: periodPts.map(() => ref) }] : [])
    ]
  }

  const lastOfKind = ptsAll[ptsAll.length - 1]

  return (
    <div className="sr-view">
      <header className="sr-view-head">
        <h1 className="sr-view-title">
          <span aria-hidden>⚖️</span> Suivi
        </h1>
        <p className="sr-view-sub">Pesée express, courbes, checklist du jour et journal rapide de tes compagnons.</p>
      </header>

      {data.animals.length === 0 ? (
        <div className="sr-empty">
          <p className="sr-empty-big" aria-hidden>⚖️</p>
          <p>Crée d’abord un compagnon, puis reviens ici pour le peser.</p>
          <button type="button" className="sr-btn primary" aria-label="Aller créer un compagnon" onClick={onNewAnimal}>
            + Créer un compagnon
          </button>
        </div>
      ) : (
        <>
          <div className="sr-chips" role="group" aria-label="Compagnon suivi">
            {data.animals.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`sr-chip${animal?.id === a.id ? ' active' : ''}`}
                aria-label={`Suivi de ${a.name}`}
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
          {lastAlert && (
            <button
              type="button"
              className="sr-banner red sr-banner-btn"
              aria-label={`Alerte pour ${lastAlert.animalName} : ${lastAlert.text} — voir les signaux quand appeler`}
              onClick={() => onGoView('sante')}
            >
              🚨 <b>{lastAlert.text}</b> — {lastAlert.signal} (voir « quand appeler » →)
            </button>
          )}
          {critBanners.map((c) => (
            <button
              key={c.label}
              type="button"
              className="sr-banner amber sr-banner-btn"
              aria-label={`Point critique ${c.label} décoché ${c.streak} jours de suite — voir les signaux`}
              onClick={() => onGoView('sante')}
            >
              ⚠️ « {c.label} » décoché {c.streak} jours de suite — voir « quand appeler » →
            </button>
          ))}

          <section className="sr-card" aria-label="Saisie express d'une mesure">
            <h2 className="sr-h2">⚖️ Nouvelle mesure{animal ? ` — ${animal.name}` : ''}</h2>
            <div className="sr-form-grid">
              <label className="sr-f-lbl">
                Grandeur mesurée
                <select className="sr-input" aria-label="Grandeur mesurée" value={kindOpt.kind} onChange={(e) => setKind(e.target.value)}>
                  {kinds.map((k) => (
                    <option key={k.kind} value={k.kind}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sr-f-lbl">
                Valeur mesurée{unit ? ` (${unit})` : ''}
                <input className="sr-input" aria-label="Valeur mesurée" type="text" inputMode="decimal" placeholder={unit ? `ex. 4,6 ${unit}` : 'ex. 4,6'} value={value} onChange={(e) => setValue(e.target.value)} />
              </label>
              <label className="sr-f-lbl">
                Date de la mesure
                <input className="sr-input" aria-label="Date de la mesure" type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} />
              </label>
              <label className="sr-f-lbl sr-f-wide">
                Note (optionnel)
                <input className="sr-input" aria-label="Note sur la mesure (optionnel)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="après le repas, après la sortie…" />
              </label>
            </div>
            {err && <p className="sr-err">{err}</p>}
            <div className="sr-pop-actions">
              <button type="button" className="sr-btn primary" aria-label="Valider la mesure" onClick={() => void saveMeasure()}>
                Valider la mesure
              </button>
            </div>
            {lastOfKind && (
              <p className="sr-hint">
                Dernière mesure : <strong>{String(lastOfKind.value).replace('.', ',')}{unit ? ` ${unit}` : ''}</strong>
                {ref ? ` (${deltaPct(lastOfKind.value, ref) > 0 ? '+' : ''}${deltaPct(lastOfKind.value, ref).toFixed(1).replace('.', ',')} % vs réf.)` : ''} · {relDate(lastOfKind.at, now)}
              </p>
            )}
          </section>

          <section className="sr-card" aria-label={`Courbe de ${kindOpt.label}`}>
            <h2 className="sr-h2">
              📈 Courbe — {kindOpt.label}{animal ? ` (${animal.name})` : ''}
            </h2>
            <div className="sr-periods" role="group" aria-label="Période affichée">
              <button type="button" className="sr-btn sr-mini" aria-label="Période précédente" onClick={() => setPeriodId(PERIODS[(PERIODS.findIndex((p) => p.id === periodId) + PERIODS.length - 1) % PERIODS.length].id)}>
                ‹
              </button>
              {PERIODS.map((p) => (
                <button key={p.id} type="button" className={`sr-btn sr-mini${periodId === p.id ? ' active' : ''}`} aria-label={`Période ${p.label}`} aria-pressed={periodId === p.id} onClick={() => setPeriodId(p.id)}>
                  {p.label}
                </button>
              ))}
              <button type="button" className="sr-btn sr-mini" aria-label="Période suivante" onClick={() => setPeriodId(PERIODS[(PERIODS.findIndex((p) => p.id === periodId) + 1) % PERIODS.length].id)}>
                ›
              </button>
            </div>
            {periodPts.length >= 2 ? (
              <ChartView data={chartData} type="line" title={`${kindOpt.label} — ${animal?.name ?? ''}`} w={640} h={260} />
            ) : (
              <p className="sr-hint">Encore {2 - periodPts.length} mesure(s) sur cette période pour tracer la courbe.</p>
            )}
          </section>

          <section className="sr-card" aria-label="Mesures récentes">
            <h2 className="sr-h2">Mesures récentes</h2>
            {myMeasures.length === 0 && <p className="sr-hint">Aucune mesure pour l’instant.</p>}
            <ul className="sr-list">
              {[...myMeasures].reverse().slice(0, 8).map((m) => {
                const mRef = m.kind === 'poids' ? animal?.refWeight : kinds.find((k) => k.kind === m.kind)?.ref
                const d = mRef ? deltaPct(m.value, mRef) : null
                const dateStr = new Date(m.at).toLocaleDateString('fr-FR')
                return (
                  <li key={m.id} className="sr-measure-line">
                    <span>
                      <strong>{m.kind}</strong> : {String(m.value).replace('.', ',')}{m.kind === 'poids' ? ' kg' : ''}
                      {d !== null && <span className={`sr-card-delta${d < 0 ? ' neg' : ''}`}> ({d > 0 ? '+' : ''}{d.toFixed(1).replace('.', ',')} %)</span>}
                      <span className="sr-hint"> · {relDate(m.at, now)}{m.note ? ` · ${m.note}` : ''}</span>
                    </span>
                    <button type="button" className="sr-btn sr-mini sr-link-del" aria-label={`Supprimer la mesure ${m.kind} ${m.value} du ${dateStr}`} onClick={() => void removeMeasure(m)}>
                      🗑
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="sr-card" aria-label="Indicateurs personnalisés">
            <h2 className="sr-h2">📊 Indicateurs personnalisés{animal ? ` de ${animal.name}` : ''}</h2>
            {(animal?.customKinds ?? []).length === 0 && <p className="sr-hint">Aucun indicateur personnalisé — ajoute par exemple « tour de cou », « durée du sommeil »…</p>}
            <ul className="sr-list">
              {(animal?.customKinds ?? []).map((k) => (
                <li key={k.name} className="sr-measure-line">
                  <span>
                    <strong>{k.name}</strong>
                    {k.unit ? ` (${k.unit})` : ''}
                    {k.ref !== undefined && <span className="sr-hint"> · réf. {String(k.ref).replace('.', ',')}</span>}
                    {k.alertPct !== undefined && <span className="sr-hint"> · alerte si −{k.alertPct} %</span>}
                  </span>
                  <button type="button" className="sr-btn sr-mini sr-link-del" aria-label={`Supprimer l’indicateur ${k.name}`} onClick={() => void removeKind(k.name)}>
                    🗑
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="sr-btn" aria-label="Nouvel indicateur personnalisé" aria-expanded={kindOpen} onClick={() => setKindOpen((o) => !o)}>
              + Nouvel indicateur
            </button>
          </section>

          <div className="sr-grid2">
            <section className="sr-card" aria-label="Checklist du jour">
              <h2 className="sr-h2">✅ Checklist du jour{animal ? ` — ${animal.name}` : ''}</h2>
              {items.length === 0 && <p className="sr-hint">Aucun point de contrôle défini.</p>}
              {items.map((it) => (
                <label key={it.id} className={`sr-check${it.critical ? ' critical' : ''}`}>
                  <input
                    type="checkbox"
                    aria-label={`${it.label} pour ${animal?.name ?? ''}`}
                    checked={todayCheck?.results[it.id] ?? false}
                    onChange={(e) => void toggleItem(it.id, e.target.checked)}
                  />
                  {it.label}
                  {it.critical && <span aria-hidden> ⚠</span>}
                  <button
                    type="button"
                    className="sr-btn sr-mini sr-link-del"
                    aria-label={`Supprimer le point ${it.label}`}
                    onClick={() => void removeItem(it)}
                  >
                    🗑
                  </button>
                </label>
              ))}
              <button type="button" className="sr-btn" aria-label="Ajouter un point de contrôle" aria-expanded={itemOpen} onClick={() => setItemOpen((o) => !o)}>
                + Ajouter un point
              </button>
              <h3 className="sr-h3">Historique</h3>
              {history.length === 0 && <p className="sr-hint">Pas encore de checklist enregistrée.</p>}
              <ul className="sr-list">
                {history.map((c) => {
                  const ok = items.filter((i) => c.results[i.id] === true).length
                  return (
                    <li key={c.id}>
                      {c.day} — {ok}/{items.length} coché(s)
                    </li>
                  )
                })}
              </ul>
            </section>

            <section className="sr-card" aria-label="Journal rapide">
              <h2 className="sr-h2">📝 Journal rapide{animal ? ` — ${animal.name}` : ''}</h2>
              <label className="sr-f-lbl">
                Nouvelle note
                <textarea className="sr-input sr-textarea" aria-label="Nouvelle note de journal" rows={2} value={jText} onChange={(e) => setJText(e.target.value)} placeholder="Ce qui s’est passé aujourd’hui…" />
              </label>
              {jErr && <p className="sr-err">{jErr}</p>}
              <div className="sr-pop-actions">
                <button type="button" className="sr-btn primary" aria-label="Ajouter la note" onClick={() => void addJournal()}>
                  Ajouter la note
                </button>
              </div>
              {myJournals.length === 0 && <p className="sr-hint">Aucune note (raccourci N depuis n’importe où).</p>}
              <ul className="sr-list">
                {myJournals.map((j) => (
                  <li key={j.id} className="sr-measure-line">
                    <span>
                      {j.text} <span className="sr-hint">· {relDate(j.at, now)}</span>
                    </span>
                    <button type="button" className="sr-btn sr-mini sr-link-del" aria-label={`Supprimer la note du ${relDate(j.at, now)}`} onClick={() => void removeJournal(j)}>
                      🗑
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}

      {kindOpen && animal && (
        <div className="sr-pop sr-form" data-pop="srkind" role="dialog" aria-label="Nouvel indicateur personnalisé">
          <h3 className="sr-pop-title">📊 Nouvel indicateur — {animal.name}</h3>
          <div className="sr-form-grid">
            <label className="sr-f-lbl">
              Nom *
              <input className="sr-input" aria-label="Nom de l’indicateur" autoFocus value={kName} onChange={(e) => setKName(e.target.value)} placeholder="ex. Tour de cou" />
            </label>
            <label className="sr-f-lbl">
              Unité
              <input className="sr-input" aria-label="Unité de l’indicateur" value={kUnit} onChange={(e) => setKUnit(e.target.value)} placeholder="ex. cm" />
            </label>
            <label className="sr-f-lbl">
              Valeur de référence
              <input className="sr-input" aria-label="Valeur de référence de l’indicateur" type="text" inputMode="decimal" value={kRef} onChange={(e) => setKRef(e.target.value)} />
            </label>
            <label className="sr-f-lbl">
              Seuil d’alerte (%)
              <input className="sr-input" aria-label="Seuil d’alerte en pourcent (optionnel)" type="text" inputMode="decimal" value={kAlert} onChange={(e) => setKAlert(e.target.value)} placeholder="ex. 5" />
            </label>
          </div>
          {kErr && <p className="sr-err">{kErr}</p>}
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label="Créer l’indicateur" onClick={() => void addKind()}>
              Créer
            </button>
            <button type="button" className="sr-btn" onClick={() => setKindOpen(false)}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {itemOpen && animal && (
        <div className="sr-pop sr-form" data-pop="sritem" role="dialog" aria-label="Nouveau point de contrôle">
          <h3 className="sr-pop-title">✅ Nouveau point de contrôle</h3>
          <div className="sr-form-grid">
            <label className="sr-f-lbl sr-f-wide">
              Libellé *
              <input className="sr-input" aria-label="Libellé du point" autoFocus value={iLabel} onChange={(e) => setILabel(e.target.value)} placeholder="ex. Griffes coupées" />
            </label>
            <label className="sr-f-lbl">
              Portée
              <select className="sr-input" aria-label="Portée du point" value={iScope} onChange={(e) => setIScope(e.target.value as 'animal' | 'general')}>
                <option value="animal">Seulement {animal.name}</option>
                <option value="general">Tous les compagnons</option>
              </select>
            </label>
            <label className="sr-check">
              <input type="checkbox" aria-label="Point critique" checked={iCritical} onChange={(e) => setICritical(e.target.checked)} />
              Point critique (remonte en bandeau si décoché plusieurs jours)
            </label>
          </div>
          {iErr && <p className="sr-err">{iErr}</p>}
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label="Créer le point" onClick={() => void addItem()}>
              Créer le point
            </button>
            <button type="button" className="sr-btn" onClick={() => setItemOpen(false)}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
